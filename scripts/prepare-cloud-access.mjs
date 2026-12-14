import { randomBytes } from 'node:crypto';
import { constants, lstatSync, mkdirSync, openSync, closeSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function prepareCloudAccess(directory = '.local') {
  const uid = process.getuid?.();
  if (uid === undefined || !constants.O_NOFOLLOW) throw new Error('Требуется Linux.');
  try { mkdirSync(directory, { mode: 0o700 }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }

  const info = lstatSync(directory);
  if (!info.isDirectory() || info.uid !== uid || (info.mode & 0o777) !== 0o700) {
    throw new Error('Каталог должен принадлежать вам и иметь права 0700.');
  }

  const path = join(directory, 'cloud-dispatcher.json');
  const fd = openSync(path, constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW | constants.O_WRONLY, 0o600);
  try {
    writeFileSync(fd, JSON.stringify({
      DISPATCHER_LOGIN: `dispatcher-${randomBytes(6).toString('hex')}`,
      DISPATCHER_PASSWORD: randomBytes(24).toString('hex'),
    }, null, 2) + '\n');
  } finally {
    closeSync(fd);
  }
  return path;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 2) throw new Error('Аргументы не поддерживаются.');
    console.log(`Реквизиты сохранены в ${prepareCloudAccess()}.`);
  } catch (error) {
    console.error(error.code === 'EEXIST' ? 'Файл уже существует. Оставлен без изменений.'
      : 'Не удалось создать закрытый файл. Проверьте владельца и права каталога .local.');
    process.exitCode = 1;
  }
}
