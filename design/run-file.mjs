// A run file: an instrument's whole printed output, kept in the tracked quality folder, so a
// number quoted from a run can be read in the run itself. Shared by e2e.mjs and a11y.mjs.

import { appendFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { pathToFileURL } from 'node:url';
import { root } from './serve.mjs';

const LF = String.fromCharCode(10);

/**
 * Starts the run file `file` (a path from the repo's root) for `instrument` (the command that
 * runs it, as `node design/a11y.mjs`). Its first line names the instrument and the local date
 * and time. From then on what the process writes through `process.stdout.write` and
 * `process.stderr.write` (console.log and console.error included) is written as before and also
 * appended to the file, one whole line at a time as each line ends, so a run that stops keeps
 * what it said. Bytes are read as UTF-8 across writes, and this machine's paths are masked on
 * whole lines, so a character or a path printed in two pieces still comes out right. A line
 * not yet ended is appended when the run ends, early or not, and when the process exits.
 *
 * A run reaches its end only through `verdict`, which prints the verdict. A run that stops
 * before that ends early: an uncaught exception (a failure before the instrument's main body
 * too), an unhandled rejection, or the process exiting any other way that reaches Node's
 * 'exit' event (`process.exit`, or nothing left to run). The file then ends with a line that
 * says the run ended early and why, followed by `failed`, and the process exits with 1. An
 * instrument that catches a stop in its own main body calls `endedEarly` with it, after what it
 * has to report and before its own FAILED verdict. An uncaught exception or unhandled rejection
 * after the verdict prints a line that says the run stopped after its verdict and why, then
 * `failed`, and exits with 1. So the last line of every run file these handlers reach is the
 * run's true verdict.
 *
 * Two stops never reach them: a signal (Ctrl+C, SIGTERM, a kill) and a crash of Node itself.
 * The file then stops where the process stopped, with no early line and no verdict, and the
 * exit code is the signal's. A run file whose last line is not a verdict line is incomplete.
 */
export function startRun({ instrument, file, failed }) {
  const path = join(root, file);
  writeFileSync(path, '');
  // What has been printed since the last line ended: masked and appended once its line ends.
  let pending = '';
  const append = (text) => {
    pending += text;
    const end = pending.lastIndexOf(LF) + 1;
    if (end === 0) return;
    appendFileSync(path, withoutMachinePaths(pending.slice(0, end)));
    pending = pending.slice(end);
  };
  /** Appends a line not yet ended, as it is. */
  const flush = () => {
    if (pending !== '') appendFileSync(path, withoutMachinePaths(pending));
    pending = '';
  };
  const decoders = [];
  for (const stream of [process.stdout, process.stderr]) {
    // One per stream: a character's first bytes wait for the rest from the same stream.
    const decoder = new StringDecoder('utf8');
    decoders.push(decoder);
    const write = stream.write.bind(stream);
    stream.write = (chunk, ...rest) => {
      append(typeof chunk === 'string' ? chunk : decoder.write(Buffer.from(chunk)));
      return write(chunk, ...rest);
    };
  }
  /** Ends a line not yet ended, so what is printed next starts a line of its own. */
  const ownLine = () => {
    if (pending !== '') process.stdout.write(LF);
  };

  let saidEarly = false;
  let ended = false;
  const endedEarly = (reason) => {
    if (saidEarly) return;
    saidEarly = true;
    ownLine();
    console.log(`RUN ENDED EARLY: ${describe(reason)}`);
  };
  const stop = (reason) => {
    ownLine();
    if (ended) {
      // Printed after the verdict: the run still fails, and says why.
      console.log(`STOPPED AFTER THE VERDICT: ${describe(reason)}`);
    } else {
      endedEarly(reason);
      ended = true;
    }
    console.log(failed);
    flush();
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
    // A character cut off at the last write comes out as U+FFFD, not lost.
    pending += decoders.map((decoder) => decoder.end()).join('');
    flush();
  });

  console.log(`${instrument}, run ${localTime(new Date())}`);
  return {
    endedEarly,
    /** Prints the verdict, one line or a line with its details under it: the run has ended. */
    verdict(...lines) {
      if (ended) return;
      ownLine();
      for (const line of lines) console.log(line);
      ended = true;
      flush();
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
