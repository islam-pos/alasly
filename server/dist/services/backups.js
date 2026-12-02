"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isRestorePending = exports.queueBackupRestore = exports.startBackupScheduler = exports.createDailyBackupIfNeeded = exports.createManualBackup = exports.getBackupsToPrune = exports.ensureLocalBackup = exports.getBackupArchivePath = exports.listBackups = exports.isSafeBackupId = exports.parseBackupName = exports.getCairoDateKey = exports.getRestoreMarkerPath = exports.getBackupDirectory = exports.resolveDatabaseFile = void 0;
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const path_1 = __importDefault(require("path"));
const tar_1 = require("tar");
const prisma_1 = require("../lib/prisma");
const offsiteBackups_1 = require("./offsiteBackups");
const dailyRetention = 30;
const manualRetention = 10;
const maxManualBackupsPerDay = 3;
const backupNamePattern = /^autocare-(daily|manual)-(\d{4}-\d{2}-\d{2})-(\d{8}T\d{6}Z)-([0-9a-f-]{36})\.tar\.gz$/;
let backupInProgress = false;
const getDataDirectory = () => path_1.default.resolve(process.env.DATA_DIR
    || (process.env.NODE_ENV === 'production' ? '/data' : path_1.default.resolve(process.cwd(), 'data')));
const getAttachmentDirectory = () => path_1.default.join(getDataDirectory(), 'repair-attachments');
const resolveDatabaseFile = (databaseUrl = process.env.DATABASE_URL, workingDirectory = process.cwd()) => {
    if (!databaseUrl?.startsWith('file:')) {
        throw new Error('DATABASE_URL must point to a SQLite file to create or restore backups');
    }
    const databasePath = decodeURIComponent(databaseUrl.slice('file:'.length).split('?')[0]);
    if (!databasePath || databasePath === ':memory:') {
        throw new Error('In-memory SQLite databases cannot be backed up');
    }
    if (path_1.default.isAbsolute(databasePath))
        return path_1.default.normalize(databasePath);
    const schemaDirectory = path_1.default.resolve(workingDirectory, 'prisma');
    return path_1.default.resolve(schemaDirectory, databasePath);
};
exports.resolveDatabaseFile = resolveDatabaseFile;
const getBackupDirectory = () => path_1.default.join(getDataDirectory(), 'backups');
exports.getBackupDirectory = getBackupDirectory;
const getRestoreMarkerPath = () => path_1.default.join((0, exports.getBackupDirectory)(), '.restore-pending.json');
exports.getRestoreMarkerPath = getRestoreMarkerPath;
const getCairoDateKey = (date = new Date()) => {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Cairo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
};
exports.getCairoDateKey = getCairoDateKey;
const parseBackupName = (filename) => {
    const match = filename.match(backupNamePattern);
    if (!match)
        return null;
    return { kind: match[1], dateKey: match[2], timestamp: match[3], uuid: match[4] };
};
exports.parseBackupName = parseBackupName;
const isSafeBackupId = (id) => (0, exports.parseBackupName)(id) !== null;
exports.isSafeBackupId = isSafeBackupId;
const getArchivePath = (id) => {
    if (!(0, exports.isSafeBackupId)(id))
        throw new Error('معرّف النسخة الاحتياطية غير صالح');
    return path_1.default.join((0, exports.getBackupDirectory)(), id);
};
const listBackups = async () => {
    const directory = (0, exports.getBackupDirectory)();
    await fs_1.promises.mkdir(directory, { recursive: true });
    const entries = await fs_1.promises.readdir(directory, { withFileTypes: true });
    const backups = await Promise.all(entries
        .filter((entry) => entry.isFile() && (0, exports.isSafeBackupId)(entry.name))
        .map(async (entry) => {
        const stats = await fs_1.promises.stat(path_1.default.join(directory, entry.name));
        const parsed = (0, exports.parseBackupName)(entry.name);
        return {
            id: entry.name,
            type: parsed.kind,
            date: stats.mtime.toISOString(),
            sizeBytes: stats.size,
        };
    }));
    const remoteBackups = await (0, offsiteBackups_1.listOffsiteBackups)();
    const remoteById = new Map(remoteBackups.map((backup) => [backup.id, backup]));
    const localIds = new Set(backups.map((backup) => backup.id));
    const merged = backups.map((backup) => ({
        ...backup,
        offsiteStatus: remoteById.has(backup.id) ? 'SYNCED' : 'NOT_SYNCED',
        offsiteSizeBytes: remoteById.get(backup.id)?.sizeBytes ?? null,
    }));
    for (const backup of remoteBackups) {
        if (localIds.has(backup.id))
            continue;
        const parsed = (0, exports.parseBackupName)(backup.id);
        if (!parsed)
            continue;
        merged.push({
            ...backup,
            type: parsed.kind,
            offsiteStatus: 'SYNCED',
            offsiteSizeBytes: backup.sizeBytes,
        });
    }
    return merged.sort((a, b) => b.date.localeCompare(a.date));
};
exports.listBackups = listBackups;
const getBackupArchivePath = (id) => getArchivePath(id);
exports.getBackupArchivePath = getBackupArchivePath;
const ensureLocalBackup = async (id) => {
    const archivePath = getArchivePath(id);
    try {
        await fs_1.promises.access(archivePath);
        return archivePath;
    }
    catch (error) {
        if (error.code !== 'ENOENT')
            throw error;
    }
    await (0, offsiteBackups_1.downloadOffsiteBackup)(id, archivePath);
    return archivePath;
};
exports.ensureLocalBackup = ensureLocalBackup;
const getBackupsToPrune = (backups) => {
    const keepCounts = { daily: dailyRetention, manual: manualRetention };
    const kept = { daily: 0, manual: 0 };
    return [...backups]
        .sort((a, b) => b.date.localeCompare(a.date))
        .filter((backup) => {
        const kind = (0, exports.parseBackupName)(backup.id)?.kind;
        if (!kind)
            return false;
        if (kept[kind] < keepCounts[kind]) {
            kept[kind] += 1;
            return false;
        }
        return true;
    })
        .map((backup) => backup.id);
};
exports.getBackupsToPrune = getBackupsToPrune;
const pruneBackups = async () => {
    const directory = (0, exports.getBackupDirectory)();
    const entries = await fs_1.promises.readdir(directory, { withFileTypes: true });
    const backups = await Promise.all(entries
        .filter((entry) => entry.isFile() && (0, exports.isSafeBackupId)(entry.name))
        .map(async (entry) => ({
        id: entry.name,
        date: (await fs_1.promises.stat(path_1.default.join(directory, entry.name))).mtime.toISOString(),
        sizeBytes: 0,
        type: (0, exports.parseBackupName)(entry.name).kind,
    })));
    await Promise.all((0, exports.getBackupsToPrune)(backups).map((id) => fs_1.promises.unlink(getArchivePath(id))));
};
const countManualBackupsForDate = async (dateKey) => {
    const backups = await (0, exports.listBackups)();
    return backups.filter((backup) => {
        const parsed = (0, exports.parseBackupName)(backup.id);
        return parsed?.kind === 'manual' && parsed.dateKey === dateKey;
    }).length;
};
const createBackup = async (kind) => {
    if (backupInProgress)
        throw new Error('توجد عملية نسخ احتياطي أخرى قيد التنفيذ');
    backupInProgress = true;
    const backupDirectory = (0, exports.getBackupDirectory)();
    const dateKey = (0, exports.getCairoDateKey)();
    const timestamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const uuid = (0, crypto_1.randomUUID)();
    const id = `autocare-${kind}-${dateKey}-${timestamp}-${uuid}.tar.gz`;
    const stageName = `.stage-${uuid}`;
    const stageDirectory = path_1.default.join(backupDirectory, stageName);
    const archivePath = path_1.default.join(backupDirectory, id);
    try {
        await fs_1.promises.mkdir(backupDirectory, { recursive: true });
        if (kind === 'manual' && await countManualBackupsForDate(dateKey) >= maxManualBackupsPerDay) {
            throw new Error('تم الوصول إلى الحد اليومي للنسخ اليدوية؛ حاول مرة أخرى غدًا');
        }
        await fs_1.promises.mkdir(stageDirectory);
        const databaseFile = (0, exports.resolveDatabaseFile)();
        await fs_1.promises.access(databaseFile);
        const snapshotPath = path_1.default.join(stageDirectory, 'database.sqlite');
        const escapedSnapshotPath = snapshotPath.replace(/'/g, "''");
        await prisma_1.prisma.$executeRawUnsafe(`VACUUM INTO '${escapedSnapshotPath}'`);
        const attachmentsDirectory = getAttachmentDirectory();
        let attachmentsIncluded = false;
        try {
            await fs_1.promises.access(attachmentsDirectory);
            await fs_1.promises.cp(attachmentsDirectory, path_1.default.join(stageDirectory, 'repair-attachments'), { recursive: true });
            attachmentsIncluded = true;
        }
        catch (error) {
            if (error.code !== 'ENOENT')
                throw error;
            await fs_1.promises.mkdir(path_1.default.join(stageDirectory, 'repair-attachments'));
        }
        const manifest = {
            formatVersion: 1,
            createdAt: new Date().toISOString(),
            type: kind,
            databaseFile: 'database.sqlite',
            attachmentsDirectory: 'repair-attachments',
            attachmentsIncluded,
        };
        await fs_1.promises.writeFile(path_1.default.join(stageDirectory, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
        await (0, tar_1.create)({ gzip: true, file: archivePath, cwd: backupDirectory }, [stageName]);
        await fs_1.promises.rename(archivePath, getArchivePath(id));
        let offsiteStatus = 'NOT_CONFIGURED';
        let offsiteError = null;
        try {
            const uploaded = await (0, offsiteBackups_1.uploadOffsiteBackup)(id, getArchivePath(id));
            offsiteStatus = uploaded.status;
        }
        catch (error) {
            offsiteStatus = 'FAILED';
            offsiteError = error instanceof Error ? error.message : String(error);
            console.error(`Offsite backup upload failed (${id}); local backup is retained:`, error);
        }
        await pruneBackups();
        return {
            ...(await (0, exports.listBackups)()).find((backup) => backup.id === id),
            offsiteStatus,
            offsiteError,
        };
    }
    catch (error) {
        await fs_1.promises.rm(archivePath, { force: true }).catch(() => undefined);
        throw error;
    }
    finally {
        await fs_1.promises.rm(stageDirectory, { recursive: true, force: true }).catch((error) => {
            console.error('Failed to remove temporary backup directory:', error);
        });
        backupInProgress = false;
    }
};
const createManualBackup = () => createBackup('manual');
exports.createManualBackup = createManualBackup;
const createDailyBackupIfNeeded = async () => {
    const nowParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Cairo',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(new Date());
    const nowValues = Object.fromEntries(nowParts.map((part) => [part.type, part.value]));
    const minutesSinceMidnight = Number(nowValues.hour) * 60 + Number(nowValues.minute);
    if (minutesSinceMidnight < 180)
        return null;
    const dateKey = (0, exports.getCairoDateKey)();
    const backups = await (0, exports.listBackups)();
    if (backups.some((backup) => {
        const parsed = (0, exports.parseBackupName)(backup.id);
        return parsed?.kind === 'daily' && parsed.dateKey === dateKey;
    }))
        return null;
    return createBackup('daily');
};
exports.createDailyBackupIfNeeded = createDailyBackupIfNeeded;
const startBackupScheduler = () => {
    let running = false;
    const checkAndCreateBackup = async () => {
        if (running)
            return;
        running = true;
        try {
            await (0, exports.createDailyBackupIfNeeded)();
        }
        catch (error) {
            console.error('Scheduled database backup failed:', error);
        }
        finally {
            running = false;
        }
    };
    void checkAndCreateBackup();
    const timer = setInterval(() => void checkAndCreateBackup(), 15 * 60 * 1000);
    timer.unref();
};
exports.startBackupScheduler = startBackupScheduler;
const queueBackupRestore = async (id, requestedBy) => {
    const archivePath = getArchivePath(id);
    const stats = await fs_1.promises.stat(archivePath);
    if (!stats.isFile())
        throw new Error('النسخة الاحتياطية غير موجودة');
    try {
        await fs_1.promises.access((0, exports.getRestoreMarkerPath)());
        throw new Error('توجد عملية استعادة معلقة بالفعل');
    }
    catch (error) {
        if (error.code !== 'ENOENT')
            throw error;
    }
    const checkpoint = await prisma_1.prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE)');
    if (checkpoint[0]?.busy) {
        throw new Error('تعذر إيقاف الكتابة إلى قاعدة البيانات؛ أعد المحاولة بعد انتهاء العمليات الجارية');
    }
    const markerPath = (0, exports.getRestoreMarkerPath)();
    await fs_1.promises.mkdir(path_1.default.dirname(markerPath), { recursive: true });
    try {
        await fs_1.promises.writeFile(markerPath, JSON.stringify({
            backupId: id,
            requestedBy,
            requestedAt: new Date().toISOString(),
        }), { encoding: 'utf8', flag: 'wx' });
    }
    catch (error) {
        if (error.code === 'EEXIST') {
            throw new Error('توجد عملية استعادة معلقة بالفعل');
        }
        throw error;
    }
};
exports.queueBackupRestore = queueBackupRestore;
const isRestorePending = async () => {
    try {
        await fs_1.promises.access((0, exports.getRestoreMarkerPath)());
        return true;
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return false;
        throw error;
    }
};
exports.isRestorePending = isRestorePending;
