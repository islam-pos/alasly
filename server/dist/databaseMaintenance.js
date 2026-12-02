"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const prisma_client_1 = require("./lib/prisma-client");
const promises_1 = require("node:fs/promises");
const node_path_1 = __importDefault(require("node:path"));
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl?.startsWith('file:')) {
    throw new Error('Database backup and restore commands require a SQLite DATABASE_URL beginning with file:');
}
const configuredDatabasePath = decodeURIComponent(databaseUrl.slice('file:'.length).split('?')[0]);
const databasePath = node_path_1.default.resolve(process.cwd(), configuredDatabasePath);
const backupDirectory = node_path_1.default.resolve(process.env.DB_BACKUP_DIRECTORY || node_path_1.default.join(node_path_1.default.dirname(databasePath), 'backups'));
const retentionDays = Number(process.env.DB_BACKUP_RETENTION_DAYS || 30);
const prisma = new prisma_client_1.PrismaClient();
const toFileUrl = (filePath) => `file:${filePath.replace(/\\/g, '/')}`;
const quoteSqlString = (value) => `'${value.replace(/'/g, "''")}'`;
const timestamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const verifyDatabase = async (filePath) => {
    const client = new prisma_client_1.PrismaClient({ datasources: { db: { url: toFileUrl(filePath) } } });
    try {
        const results = await client.$queryRawUnsafe('PRAGMA integrity_check');
        if (results.length !== 1 || results[0].integrity_check !== 'ok') {
            throw new Error(`SQLite integrity check failed for ${filePath}`);
        }
    }
    finally {
        await client.$disconnect();
    }
};
const createBackup = async (force) => {
    if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 3650) {
        throw new Error('DB_BACKUP_RETENTION_DAYS must be an integer between 1 and 3650');
    }
    const databaseInfo = await (0, promises_1.stat)(databasePath);
    if (!databaseInfo.isFile() || databaseInfo.size === 0) {
        throw new Error(`SQLite database is missing or empty: ${databasePath}`);
    }
    await (0, promises_1.mkdir)(backupDirectory, { recursive: true });
    const existingBackups = (await (0, promises_1.readdir)(backupDirectory))
        .filter((name) => /^autocare-.*\.db$/.test(name))
        .map((name) => node_path_1.default.join(backupDirectory, name));
    if (!force) {
        const recentBackups = await Promise.all(existingBackups.map(async (filePath) => ({
            filePath,
            modifiedAt: (await (0, promises_1.stat)(filePath)).mtimeMs,
        })));
        const latestBackup = recentBackups.reduce((latest, backup) => Math.max(latest, backup.modifiedAt), 0);
        if (latestBackup && Date.now() - latestBackup < 24 * 60 * 60 * 1000) {
            console.log(`Using recent database backup: ${node_path_1.default.basename(recentBackups.find((backup) => backup.modifiedAt === latestBackup).filePath)}`);
            const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
            await Promise.all(existingBackups.map(async (filePath) => {
                const fileInfo = await (0, promises_1.stat)(filePath);
                if (fileInfo.mtimeMs < cutoff)
                    await (0, promises_1.rm)(filePath);
            }));
            return;
        }
    }
    const backupPath = node_path_1.default.join(backupDirectory, `autocare-${timestamp()}.db`);
    await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(FULL)');
    await prisma.$executeRawUnsafe(`VACUUM INTO ${quoteSqlString(backupPath)}`);
    await verifyDatabase(backupPath);
    console.log(`Database backup created and verified: ${backupPath}`);
    const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    await Promise.all(existingBackups.map(async (filePath) => {
        const fileInfo = await (0, promises_1.stat)(filePath);
        if (fileInfo.mtimeMs < cutoff)
            await (0, promises_1.rm)(filePath);
    }));
};
const restoreBackup = async (sourceFile) => {
    const sourcePath = node_path_1.default.resolve(process.cwd(), sourceFile);
    if (sourcePath === databasePath)
        throw new Error('The restore file cannot be the active database');
    const sourceInfo = await (0, promises_1.stat)(sourcePath);
    if (!sourceInfo.isFile() || sourceInfo.size === 0)
        throw new Error('The restore file is empty or is not a regular file');
    await verifyDatabase(sourcePath);
    await (0, promises_1.mkdir)(backupDirectory, { recursive: true });
    await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE)');
    const safetyBackup = node_path_1.default.join(backupDirectory, `autocare-before-restore-${timestamp()}.db`);
    await prisma.$executeRawUnsafe(`VACUUM INTO ${quoteSqlString(safetyBackup)}`);
    await verifyDatabase(safetyBackup);
    await prisma.$disconnect();
    const temporaryPath = `${databasePath}.restore-${timestamp()}`;
    const previousPath = `${databasePath}.previous-${timestamp()}`;
    await (0, promises_1.copyFile)(sourcePath, temporaryPath);
    await verifyDatabase(temporaryPath);
    for (const suffix of ['-wal', '-shm']) {
        const sidecarPath = `${databasePath}${suffix}`;
        try {
            const sidecar = await (0, promises_1.stat)(sidecarPath);
            if (sidecar.size > 0) {
                await (0, promises_1.rm)(temporaryPath, { force: true });
                throw new Error(`Database sidecar ${sidecarPath} is not empty; stop all server processes before restoring`);
            }
        }
        catch (error) {
            if (error.code !== 'ENOENT')
                throw error;
        }
    }
    await (0, promises_1.rename)(databasePath, previousPath);
    try {
        await (0, promises_1.rename)(temporaryPath, databasePath);
    }
    catch (error) {
        await (0, promises_1.rename)(previousPath, databasePath);
        throw error;
    }
    await (0, promises_1.rm)(previousPath, { force: true });
    console.log(`Database restored and verified from: ${sourcePath}`);
    console.log(`Pre-restore safety backup: ${safetyBackup}`);
};
const main = async () => {
    const [operation, argument] = process.argv.slice(2);
    if (operation === 'backup') {
        await createBackup(process.argv.includes('--force'));
        return;
    }
    if (operation === 'restore' && argument && !argument.startsWith('--')) {
        if (!process.argv.includes('--confirm')) {
            throw new Error('Restore requires --confirm after stopping the server and verifying the backup file');
        }
        await restoreBackup(argument);
        return;
    }
    throw new Error('Usage: databaseMaintenance.js backup [--force] | restore <backup.db> --confirm');
};
main()
    .catch((error) => {
    console.error('Database maintenance failed:', error);
    process.exitCode = 1;
})
    .finally(() => prisma.$disconnect());
