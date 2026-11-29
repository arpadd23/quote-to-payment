// A run file: an instrument's whole printed output, kept in the tracked quality folder, so a
// number quoted from a run can be read in the run itself. Shared by e2e.mjs and a11y.mjs.

import { appendFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { root } from './serve.mjs';

/**
 * Starts the run file `file` (a path from the repo's root) for `instrument` (the command that
 * runs it, as `node design/a11y.mjs`). Its first line names the instrument and the local date
 * and time. From then on everything the process prints, on stdout or stderr, is printed as
 * before and also appended to the file as it is printed, so a run that stops keeps what it said.
 *
 * A run reaches its end only through `verdict`, which prints the verdict. A run that stops
 * before that ends early: an uncaught exception (a failure before the instrument's main body
 * too), an unhandled rejection, or the process exiting any other way. The file then ends with a
 * line that says the run ended early and why, followed by `failed`, and the process exits with
 * 1. An instrument that catches a stop in its own main body calls `endedEarly` with it, after
 * what it has to report and before its own FAILED verdict.
 */
export function startRun({ instrument, file, failed }) {
  const path = join(root, file);
  writeFileSync(path, '');
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write.bind(stream);
    stream.write = (chunk, ...rest) => {
      appendFileSync(path, withoutMachinePaths(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8')));
      return write(chunk, ...rest);
    };
  }

  let saidEarly = false;
  let ended = false;
  const endedEarly = (reason) => {
    if (saidEarly) return;
    saidEarly = true;
    console.log(`RUN ENDED EARLY: ${describe(reason)}`);
  };
  const stop = (reason) => {
    if (ended) {
      // Printed after the verdict: the run still fails, and says why.
      console.log(`STOPPED AFTER THE VERDICT: ${describe(reason)}`);
    } else {
      endedEarly(reason);
      ended = true;
      console.log(failed);
    }
    process.exitCode = 1;
  };
  // Both replace Node's own report of the error, which the stop line now carries.
  process.on('uncaughtException', (error) => {
    stop(error);
    process.exit();
  });
  process.on('unhandledRejection', (reason) => {
    stop(reason);
    process.exit();
  });
  process.on('exit', (code) => {
    if (!ended) stop(`the process exited with code ${code} before its verdict`);
  });

  console.log(`${instrument}, run ${localTime(new Date())}`);
  return {
    endedEarly,
    /** Prints the verdict, one line or a line with its details under it: the run has ended. */
    verdict(...lines) {
      if (ended) return;
      for (const line of lines) console.log(line);
      ended = true;
    },
  };
}

function describe(reason) {
  return reason instanceof Error ? (reason.stack ?? reason.message) : String(reason);
}

function localTime(date) {
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}`;
}

const BACKSLASH = String.fromCharCode(92);
const forward = (path) => path.split(BACKSLASH).join('/');

/**
 * Where a stack or an error can name this machine: the repo's folder (which then reads as a
 * path from the repo's root) and the user's home (which reads as ~), each as a file URL and
 * with either slash. The repo's folder first: it may sit inside the home.
 */
const MACHINE_PATHS = [
  ...[pathToFileURL(root).href, root, forward(root)].map((path) => [path, '']),
  ...[pathToFileURL(homedir()).href, homedir(), forward(homedir())].map((path) => [path, '~']),
].filter(([path]) => path.length > 3);

function withoutMachinePaths(text) {
  return MACHINE_PATHS.reduce((out, [path, instead]) => out.split(path).join(instead), text);
}
