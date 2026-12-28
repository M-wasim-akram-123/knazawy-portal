import bcrypt from 'bcryptjs';

import { MIN_BOOTSTRAP_PASSWORD, bootstrap, bootstrapInput } from './bootstrap';

const good = {
  BOOTSTRAP_ADMIN_EMAIL: '  Owner@Karam.Example ',
  BOOTSTRAP_ADMIN_PASSWORD: 'a-long-first-password',
};

function fakePrisma(administrators: number) {
  const tx = {
    organisation: {
      upsert: jest.fn().mockResolvedValue({ id: 'org-1' }),
    },
    branch: {
      upsert: jest.fn().mockResolvedValue({ id: 'branch-1' }),
    },
    user: {
      create: jest.fn().mockResolvedValue({ id: 'user-1' }),
    },
  };
  const prisma = {
    user: {
      count: jest.fn().mockResolvedValue(administrators),
      create: tx.user.create,
    },
    $transaction: (run: (client: typeof tx) => Promise<unknown>) => run(tx),
  };
  return { prisma: prisma as never, tx };
}

describe('bootstrapInput', () => {
  it('reads the email in lower case and gives the default name', () => {
    expect(bootstrapInput(good)).toEqual({
      email: 'owner@karam.example',
      name: 'Karam Administrator',
      password: 'a-long-first-password',
    });
  });

  it('uses the name it is given', () => {
    expect(bootstrapInput({ ...good, BOOTSTRAP_ADMIN_NAME: ' Sadia ' }).name).toBe('Sadia');
  });

  it('refuses a missing or malformed email', () => {
    expect(() =>
      bootstrapInput({ BOOTSTRAP_ADMIN_PASSWORD: good.BOOTSTRAP_ADMIN_PASSWORD }),
    ).toThrow('BOOTSTRAP_ADMIN_EMAIL');
    expect(() => bootstrapInput({ ...good, BOOTSTRAP_ADMIN_EMAIL: 'not-an-email' })).toThrow(
      'BOOTSTRAP_ADMIN_EMAIL',
    );
  });

  it('refuses a short password', () => {
    expect(() =>
      bootstrapInput({ ...good, BOOTSTRAP_ADMIN_PASSWORD: 'x'.repeat(MIN_BOOTSTRAP_PASSWORD - 1) }),
    ).toThrow(`at least ${MIN_BOOTSTRAP_PASSWORD} characters`);
  });
});

describe('bootstrap', () => {
  const input = bootstrapInput(good);

  it('does nothing when an administrator already exists', async () => {
    const { prisma, tx } = fakePrisma(1);
    await expect(bootstrap(prisma, input)).resolves.toBe('already-bootstrapped');
    expect(tx.organisation.upsert).not.toHaveBeenCalled();
    expect(tx.branch.upsert).not.toHaveBeenCalled();
    expect(tx.user.create).not.toHaveBeenCalled();
  });

  it('creates the Karam organisation, the MAIN branch, and the administrator', async () => {
    const { prisma, tx } = fakePrisma(0);
    await expect(bootstrap(prisma, input)).resolves.toBe('created');

    expect(tx.organisation.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { code: 'karam' } }),
    );
    expect(tx.branch.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organisationId_code: { organisationId: 'org-1', code: 'MAIN' } },
      }),
    );

    const created = tx.user.create.mock.calls[0][0].data;
    expect(created).toMatchObject({
      organisationId: 'org-1',
      branchId: 'branch-1',
      email: 'owner@karam.example',
      role: 'ADMINISTRATOR',
      status: 'ACTIVE',
    });
    expect(created.passwordHash).not.toContain('a-long-first-password');
    await expect(bcrypt.compare('a-long-first-password', created.passwordHash)).resolves.toBe(true);
  });
});
