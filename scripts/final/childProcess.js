#!/usr/bin/env node
/** Execute one wrapper child and terminate its whole process group on timeout. */
import { spawn } from 'node:child_process';

const payload = JSON.parse(process.argv[2] ?? 'null');
if (!payload?.executable || !Array.isArray(payload.args)) throw new Error('invalid child payload');
const detached = process.platform !== 'win32';
const child = spawn(payload.executable, payload.args, {
  env: process.env,
  shell: false,
  detached,
  stdio: ['ignore', 'inherit', 'inherit'],
});
let timedOut = false;
let closed = false;

function killTree(signal) {
  if (!child.pid || closed) return;
  try {
    if (detached) process.kill(-child.pid, signal);
    else child.kill(signal);
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
}

const timer = setTimeout(() => {
  timedOut = true;
  killTree('SIGTERM');
  setTimeout(() => killTree('SIGKILL'), 5000).unref();
}, payload.timeoutMs);

for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    killTree('SIGTERM');
    process.exitCode = 128;
  });

child.on('error', (error) => {
  clearTimeout(timer);
  console.error(error.message);
  process.exitCode = 1;
});
child.on('close', (code, signal) => {
  closed = true;
  clearTimeout(timer);
  if (timedOut) {
    console.error(`command timed out after ${payload.timeoutMs / 1000} s`);
    process.exitCode = 124;
  } else if (signal) {
    console.error(`command killed by ${signal}`);
    process.exitCode = 128;
  } else process.exitCode = code ?? 1;
});
