import { OrganisationType, PrismaClient, UserRole, UserStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';

/**
 * Creates the first administrator on a new database. Migrations make the tables but add no rows,
 * and the users screens need an administrator who is already signed in, so something has to make
 * the first one. This runs once as a one-off task. It never changes an existing database: if any
 * administrator exists, it does nothing.
 *
 * Run it from the API image: node packages/api/dist/scripts/bootstrap.js
 */

export const MIN_BOOTSTRAP_PASSWORD = 12;
const BCRYPT_COST = 12;
const DEFAULT_NAME = 'Karam Administrator';

export interface BootstrapInput {
  email: string;
  name: string;
  password: string;
}

export function bootstrapInput(env: NodeJS.ProcessEnv): BootstrapInput {
  const email = (env.BOOTSTRAP_ADMIN_EMAIL ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Set BOOTSTRAP_ADMIN_EMAIL to the email address of the first administrator.');
  }
  const password = env.BOOTSTRAP_ADMIN_PASSWORD ?? '';
  if (password.length < MIN_BOOTSTRAP_PASSWORD) {
    throw new Error(
      `Set BOOTSTRAP_ADMIN_PASSWORD to at least ${MIN_BOOTSTRAP_PASSWORD} characters.`,
    );
  }
  const name = (env.BOOTSTRAP_ADMIN_NAME ?? '').trim() || DEFAULT_NAME;
  return { email, name, password };
}

export type BootstrapResult = 'created' | 'already-bootstrapped';

export async function bootstrap(
  prisma: PrismaClient,
  input: BootstrapInput,
): Promise<BootstrapResult> {
  const administrators = await prisma.user.count({ where: { role: UserRole.ADMINISTRATOR } });
  if (administrators > 0) return 'already-bootstrapped';

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  await prisma.$transaction(async (tx) => {
    const organisation = await tx.organisation.upsert({
      where: { code: 'karam' },
      update: {},
      create: { code: 'karam', type: OrganisationType.KARAM, name: 'Karam Restaurant' },
    });
    const branch = await tx.branch.upsert({
      where: { organisationId_code: { organisationId: organisation.id, code: 'MAIN' } },
      update: {},
      create: { organisationId: organisation.id, code: 'MAIN', name: 'Karam Restaurant' },
    });
    await tx.user.create({
      data: {
        organisationId: organisation.id,
        branchId: branch.id,
        name: input.name,
        email: input.email,
        role: UserRole.ADMINISTRATOR,
        status: UserStatus.ACTIVE,
        passwordHash,
      },
    });
  });
  return 'created';
}

async function run(): Promise<void> {
  const input = bootstrapInput(process.env);
  const prisma = new PrismaClient();
  try {
    const result = await bootstrap(prisma, input);
    console.info(
      result === 'created'
        ? `Created the first administrator ${input.email}.`
        : 'An administrator already exists. Nothing was changed.',
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  run().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
