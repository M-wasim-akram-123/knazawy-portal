import { mkdtemp, readFile, rm } from 'fs/promises';
import os from 'os';
import path from 'path';

import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';

import {
  BillFiles,
  LocalBillStore,
  S3BillStore,
  assertSafeKey,
  createBillStore,
  type S3Sender,
} from './bill-files';

const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02]);

describe('assertSafeKey', () => {
  it('accepts the key a bill is saved under', () => {
    expect(() => assertSafeKey('org-1/3f2c.jpg')).not.toThrow();
  });

  it.each([
    '',
    '/org-1/a.jpg',
    '../a.jpg',
    'org-1/../a.jpg',
    'org-1//a.jpg',
    'org-1\\a.jpg',
    './a.jpg',
  ])('refuses %p', (key) => {
    expect(() => assertSafeKey(key)).toThrow('Bill path escapes storage.');
  });
});

describe('LocalBillStore', () => {
  let directory = '';

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), 'karam-bills-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('writes, reads, and removes a file under the folder', async () => {
    const store = new LocalBillStore(directory);
    await store.put('org-1/a.jpg', bytes);
    expect(await readFile(path.join(directory, 'org-1', 'a.jpg'))).toEqual(bytes);
    expect(await store.get('org-1/a.jpg')).toEqual(bytes);
    await store.delete('org-1/a.jpg');
    await expect(store.get('org-1/a.jpg')).rejects.toThrow();
  });

  it('does not fail when removing a file that is already gone', async () => {
    await expect(new LocalBillStore(directory).delete('org-1/none.jpg')).resolves.toBeUndefined();
  });

  it('refuses a key that climbs out of the folder', async () => {
    const store = new LocalBillStore(directory);
    await expect(store.get('../secret.txt')).rejects.toThrow('Bill path escapes storage.');
    await expect(store.put('org-1/../../x.jpg', bytes)).rejects.toThrow(
      'Bill path escapes storage.',
    );
  });
});

describe('S3BillStore', () => {
  function fakeClient(response: unknown = {}): { client: S3Sender; sent: unknown[] } {
    const sent: unknown[] = [];
    const client: S3Sender = {
      send: (command) => {
        sent.push(command);
        return Promise.resolve(response);
      },
    };
    return { client, sent };
  }

  it('puts the file in the bucket, encrypted at rest', async () => {
    const { client, sent } = fakeClient();
    await new S3BillStore('karam-bills', client).put('org-1/a.jpg', bytes);
    const command = sent[0] as PutObjectCommand;
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toEqual({
      Bucket: 'karam-bills',
      Key: 'org-1/a.jpg',
      Body: bytes,
      ServerSideEncryption: 'AES256',
    });
  });

  it('reads the file back as bytes', async () => {
    const { client, sent } = fakeClient({
      Body: { transformToByteArray: () => Promise.resolve(new Uint8Array(bytes)) },
    });
    const read = await new S3BillStore('karam-bills', client).get('org-1/a.jpg');
    expect(read).toEqual(bytes);
    const command = sent[0] as GetObjectCommand;
    expect(command).toBeInstanceOf(GetObjectCommand);
    expect(command.input).toEqual({ Bucket: 'karam-bills', Key: 'org-1/a.jpg' });
  });

  it('fails when the object has no body', async () => {
    const { client } = fakeClient({});
    await expect(new S3BillStore('karam-bills', client).get('org-1/a.jpg')).rejects.toThrow(
      'Bill file is empty.',
    );
  });

  it('lets a missing object surface as an error so the caller can answer "not found"', async () => {
    const client: S3Sender = { send: () => Promise.reject(new Error('NoSuchKey')) };
    await expect(new S3BillStore('karam-bills', client).get('org-1/a.jpg')).rejects.toThrow(
      'NoSuchKey',
    );
  });

  it('deletes the object', async () => {
    const { client, sent } = fakeClient();
    await new S3BillStore('karam-bills', client).delete('org-1/a.jpg');
    const command = sent[0] as DeleteObjectCommand;
    expect(command).toBeInstanceOf(DeleteObjectCommand);
    expect(command.input).toEqual({ Bucket: 'karam-bills', Key: 'org-1/a.jpg' });
  });

  it('refuses a key that climbs out of storage before it calls S3', async () => {
    const { client, sent } = fakeClient();
    const store = new S3BillStore('karam-bills', client);
    await expect(store.get('../other/a.jpg')).rejects.toThrow('Bill path escapes storage.');
    await expect(store.delete('/a.jpg')).rejects.toThrow('Bill path escapes storage.');
    expect(sent).toHaveLength(0);
  });
});

describe('createBillStore', () => {
  it('uses S3 when a bucket is named', () => {
    expect(
      createBillStore({ BILL_STORAGE_BUCKET: 'karam-bills', NODE_ENV: 'production' }),
    ).toBeInstanceOf(S3BillStore);
  });

  it('uses a folder when one is named', () => {
    const store = createBillStore({ BILL_STORAGE_DIR: '/data/bills', NODE_ENV: 'production' });
    expect(store).toBeInstanceOf(LocalBillStore);
    expect((store as LocalBillStore).root()).toBe(path.resolve('/data/bills'));
  });

  it('falls back to ./data/bills on a developer machine', () => {
    const store = createBillStore({ NODE_ENV: 'development' });
    expect(store).toBeInstanceOf(LocalBillStore);
    expect((store as LocalBillStore).root()).toBe(path.resolve(process.cwd(), 'data', 'bills'));
  });

  it('refuses to start in production with nowhere named to keep bills', () => {
    expect(() => createBillStore({ NODE_ENV: 'production' })).toThrow(
      'Set BILL_STORAGE_BUCKET (S3) or BILL_STORAGE_DIR (a disk that is kept)',
    );
  });

  it('treats a blank bucket as not set', () => {
    expect(() => createBillStore({ BILL_STORAGE_BUCKET: '  ', NODE_ENV: 'production' })).toThrow(
      'Set BILL_STORAGE_BUCKET',
    );
  });
});

describe('BillFiles', () => {
  it('saves under the organisation with a fresh name and returns the key', async () => {
    const put = jest.fn().mockResolvedValue(undefined);
    const files = new BillFiles({ put, get: jest.fn(), delete: jest.fn() });
    const key = await files.save('org-1', '.pdf', bytes);
    expect(key).toMatch(/^org-1\/[0-9a-f-]{36}\.pdf$/);
    expect(put).toHaveBeenCalledWith(key, bytes);
  });

  it('reads and removes by key', async () => {
    const get = jest.fn().mockResolvedValue(bytes);
    const del = jest.fn().mockResolvedValue(undefined);
    const files = new BillFiles({ put: jest.fn(), get, delete: del });
    expect(await files.read('org-1/a.jpg')).toEqual(bytes);
    await files.remove('org-1/a.jpg');
    expect(del).toHaveBeenCalledWith('org-1/a.jpg');
  });
});
