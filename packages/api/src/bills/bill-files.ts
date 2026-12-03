import { randomUUID } from 'crypto';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import path from 'path';

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Injectable } from '@nestjs/common';

/**
 * Where bill photos and PDFs are kept. A bill is stored under the key
 * `<organisationId>/<uuid>.<extension>`, and that key is what the database remembers, so the same
 * key works on a disk and in a bucket.
 */
export interface BillStore {
  put(key: string, bytes: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

/** The keys come from our own records, but a key that climbs out of storage is never read. */
export function assertSafeKey(key: string): void {
  const parts = key.split('/');
  const unsafe =
    key.length === 0 ||
    key.startsWith('/') ||
    key.includes('\\') ||
    parts.some((part) => part === '' || part === '.' || part === '..');
  if (unsafe) throw new Error('Bill path escapes storage.');
}

/** Files on a disk. Fine on a developer machine or a server with a disk that is kept. */
export class LocalBillStore implements BillStore {
  constructor(private readonly directory: string) {}

  root(): string {
    return path.resolve(this.directory);
  }

  async put(key: string, bytes: Buffer): Promise<void> {
    const absolute = this.resolve(key);
    await mkdir(path.dirname(absolute), { recursive: true });
    await writeFile(absolute, bytes);
  }

  async get(key: string): Promise<Buffer> {
    return readFile(this.resolve(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }

  private resolve(key: string): string {
    assertSafeKey(key);
    const root = this.root();
    const absolute = path.resolve(root, key);
    if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) {
      throw new Error('Bill path escapes storage.');
    }
    return absolute;
  }
}

/** The part of the S3 client this store uses, so a test can stand in for it. */
export interface S3Sender {
  send(command: unknown): Promise<unknown>;
}

interface S3ObjectBody {
  transformToByteArray(): Promise<Uint8Array>;
}

/** Objects in an S3 bucket, encrypted at rest. Credentials come from the task or instance role. */
export class S3BillStore implements BillStore {
  constructor(
    private readonly bucket: string,
    private readonly client: S3Sender,
  ) {}

  async put(key: string, bytes: Buffer): Promise<void> {
    assertSafeKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: bytes,
        ServerSideEncryption: 'AES256',
      }),
    );
  }

  async get(key: string): Promise<Buffer> {
    assertSafeKey(key);
    const result = (await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
    )) as { Body?: S3ObjectBody };
    if (!result.Body) throw new Error('Bill file is empty.');
    return Buffer.from(await result.Body.transformToByteArray());
  }

  async delete(key: string): Promise<void> {
    assertSafeKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}

/**
 * S3 when BILL_STORAGE_BUCKET is set. Otherwise a folder: BILL_STORAGE_DIR, or ./data/bills on a
 * developer machine. In production a folder must be named on purpose, because a container's own
 * disk is wiped on every deploy and the bills would be lost.
 */
export function createBillStore(env: NodeJS.ProcessEnv = process.env): BillStore {
  const bucket = env.BILL_STORAGE_BUCKET?.trim();
  if (bucket) return new S3BillStore(bucket, new S3Client({}));

  const directory = env.BILL_STORAGE_DIR?.trim();
  if (!directory && env.NODE_ENV === 'production') {
    throw new Error('Set BILL_STORAGE_BUCKET (S3) or BILL_STORAGE_DIR (a disk that is kept)');
  }
  return new LocalBillStore(directory || path.join(process.cwd(), 'data', 'bills'));
}

@Injectable()
export class BillFiles {
  constructor(private readonly store: BillStore) {}

  async save(organisationId: string, extension: string, bytes: Buffer): Promise<string> {
    const key = path.posix.join(organisationId, `${randomUUID()}${extension}`);
    await this.store.put(key, bytes);
    return key;
  }

  read(key: string): Promise<Buffer> {
    return this.store.get(key);
  }

  remove(key: string): Promise<void> {
    return this.store.delete(key);
  }
}
