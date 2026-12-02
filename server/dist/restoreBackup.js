"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.restorePendingBackup = void 0;
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = __importDefault(require("path"));
const prisma_client_1 = require("./lib/prisma-client");
const tar_1 = require("tar");
const backups_1 = require("./services/backups");
const restorePendingBackup = async () => {
    const markerPath = (0, backups_1.getRestoreMarkerPath)();
    let marker = null;
    try {
        marker = JSON.parse(await fs_1.promises.readFile(markerPath, 'utf8'));
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return;
        throw new Error('تعذرت قراءة طلب الاستعادة المعلق');
    }
    if (!marker || !(0, backups_1.isSafeBackupId)(marker.backupId)) {
        throw new Error('معرّف النسخة الاحتياطية في طلب الاستعادة غير صالح');
    }
    const backupDirectory = (0, backups_1.getBackupDirectory)();
    const restoreDirectory = path_1.default.join(backupDirectory, `.restore-${(0, crypto_1.randomUUID)()}`);
    const archivePath = (0, backups_1.getBackupArchivePath)(marker.backupId);
    const databaseFile = (0, backups_1.resolveDatabaseFile)();
    const dataDirectory = path_1.default.dirname(backupDirectory);
    const productionAttachmentDirectory = path_1.default.join(dataDirectory, 'repair-attachments');
    const safetyDirectory = path_1.default.join(backupDirectory, `pre-restore-${new Date().toISOString().replace(/[:.]/g, '-')}`);
    const walPath = `${databaseFile}-wal`;
    const shmPath = `${databaseFile}-shm`;
    await fs_1.promises.mkdir(restoreDirectory, { recursive: true });
    try {
        await (0, tar_1.extract)({ file: archivePath, cwd: restoreDirectory, strip: 1, strict: true });
        const manifest = JSON.parse(await fs_1.promises.readFile(path_1.default.join(restoreDirectory, 'manifest.json'), 'utf8'));
        if (manifest.formatVersion !== 1 || manifest.databaseFile !== 'database.sqlite'
            || manifest.attachmentsDirectory !== 'repair-attachments') {
            throw new Error('صيغة النسخة الاحتياطية غير مدعومة أو غير مكتملة');
        }
        const stagedDatabasePath = path_1.default.join(restoreDirectory, 'database.sqlite');
        const stagedPrisma = new prisma_client_1.PrismaClient({
            datasources: { db: { url: `file:${stagedDatabasePath}` } },
        });
        try {
            const integrity = await stagedPrisma.$queryRawUnsafe('PRAGMA integrity_check');
            if (integrity.length !== 1 || integrity[0].integrity_check !== 'ok') {
                throw new Error('فشل فحص سلامة قاعدة البيانات الموجودة في النسخة الاحتياطية');
            }
        }
        finally {
            await stagedPrisma.$disconnect();
        }
        await fs_1.promises.mkdir(safetyDirectory, { recursive: true });
        let databaseMoved = false;
        let databaseReplaced = false;
        let attachmentsMoved = false;
        let attachmentsReplaced = false;
        try {
            await fs_1.promises.rename(databaseFile, path_1.default.join(safetyDirectory, 'database-before-restore.sqlite'));
            databaseMoved = true;
            await fs_1.promises.rename(stagedDatabasePath, databaseFile);
            databaseReplaced = true;
            await fs_1.promises.rm(walPath, { force: true });
            await fs_1.promises.rm(shmPath, { force: true });
            const stagedAttachments = path_1.default.join(restoreDirectory, 'repair-attachments');
            if (await fs_1.promises.stat(stagedAttachments).then(() => true).catch(() => false)) {
                await fs_1.promises.rename(productionAttachmentDirectory, path_1.default.join(safetyDirectory, 'repair-attachments-before-restore'))
                    .catch((error) => {
                    if (error.code !== 'ENOENT')
                        throw error;
                });
                attachmentsMoved = true;
                await fs_1.promises.rename(stagedAttachments, productionAttachmentDirectory);
                attachmentsReplaced = true;
            }
            await fs_1.promises.rm(markerPath);
        }
        catch (error) {
            if (databaseReplaced)
                await fs_1.promises.rm(databaseFile, { force: true }).catch(() => undefined);
            if (databaseMoved) {
                await fs_1.promises.rename(path_1.default.join(safetyDirectory, 'database-before-restore.sqlite'), databaseFile).catch((rollbackError) => {
                    console.error('Database restore rollback failed:', rollbackError);
                });
            }
            if (attachmentsMoved) {
                if (attachmentsReplaced)
                    await fs_1.promises.rm(productionAttachmentDirectory, { recursive: true, force: true }).catch(() => undefined);
                await fs_1.promises.rename(path_1.default.join(safetyDirectory, 'repair-attachments-before-restore'), productionAttachmentDirectory)
                    .catch((rollbackError) => console.error('Attachment restore rollback failed:', rollbackError));
            }
            throw error;
        }
        console.log(`Database and attachments restored from ${marker.backupId}; safety copy: ${safetyDirectory}`);
    }
    finally {
        await fs_1.promises.rm(restoreDirectory, { recursive: true, force: true }).catch((error) => {
            console.error('Failed to remove restore staging directory:', error);
        });
    }
};
exports.restorePendingBackup = restorePendingBackup;
if (require.main === module) {
    (0, exports.restorePendingBackup)().catch((error) => {
        console.error('Pending backup restore failed; the restore request remains available for retry:', error);
        process.exitCode = 1;
    });
}
