import {randomBytes} from 'node:crypto';
import {access, mkdir, readFile, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';

function markerPath(directory, port, pid) {
  return join(directory, `windows-sidecar-${port}-${pid}.json`);
}

export async function watchWindowsHelper(directory, port, stop) {
  const marker = markerPath(directory, port, process.pid);
  const token = randomBytes(16).toString('hex');
  const signal = `${marker}.${token}.stop`;
  await mkdir(directory, {recursive:true});
  await writeFile(marker, JSON.stringify({token}), {mode:0o600});

  const timer = setInterval(() => {
    void access(signal).then(() => {
      clearInterval(timer);
      return stop();
    }).catch(error => {
      if (error.code !== 'ENOENT') console.error(error.message);
    });
  }, 250);
  timer.unref();

  return async () => {
    clearInterval(timer);
    await Promise.all([rm(signal, {force:true}), rm(marker, {force:true})]);
  };
}

export async function requestWindowsHelperStop(directory, port, pid) {
  if (!Number.isSafeInteger(pid) || pid <= 1 || pid === process.pid) return false;
  const marker = markerPath(directory, port, pid);
  let token;
  try {
    token = JSON.parse(await readFile(marker, 'utf8'))?.token;
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return false;
    throw error;
  }
  if (typeof token !== 'string' || !/^[a-f0-9]{32}$/.test(token)) return false;
  try {
    await writeFile(`${marker}.${token}.stop`, '', {flag:'wx', mode:0o600});
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  return true;
}
