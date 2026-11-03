#!/usr/bin/env node
'use strict';

// Enforces the CodeQL severity threshold from docs/security-gates.md.
//
// This repository is private and GitHub Advanced Security is not enabled, so
// CodeQL results cannot be uploaded to the Security tab and GitHub cannot gate
// the merge for us. The workflow writes SARIF to disk instead and this script
// reads it and decides whether the build passes.

const fs = require('fs');
const path = require('path');

const BANDS = [
  { name: 'critical', min: 9.0 },
  { name: 'high', min: 7.0 },
  { name: 'medium', min: 4.0 },
  { name: 'low', min: 0.0 },
];

const resultsDir = process.argv[2] || 'codeql-results';
const threshold = Number.parseFloat(process.env.CODEQL_FAIL_THRESHOLD || '7.0');

function sarifFiles(dir) {
  if (!fs.existsSync(dir)) {
    return [];
  }
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sarif'))
    .map((entry) => path.join(dir, entry.name));
}

// CodeQL spreads rule metadata across the driver and the query pack extensions.
function ruleIndex(run) {
  const tool = run.tool || {};
  const components = [tool.driver].concat(tool.extensions || []).filter(Boolean);
  const index = new Map();
  for (const component of components) {
    for (const rule of component.rules || []) {
      index.set(rule.id, rule);
    }
  }
  return index;
}

function severityOf(rule) {
  const raw = rule && rule.properties && rule.properties['security-severity'];
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : null;
}

function bandOf(severity) {
  return BANDS.find((band) => severity >= band.min).name;
}

function locationOf(result) {
  const physical =
    result.locations &&
    result.locations[0] &&
    result.locations[0].physicalLocation;
  if (!physical) {
    return 'unknown location';
  }
  const uri = (physical.artifactLocation && physical.artifactLocation.uri) || 'unknown file';
  const line = physical.region && physical.region.startLine;
  return line ? `${uri}:${line}` : uri;
}

function collectFindings(files) {
  const findings = [];
  for (const file of files) {
    const sarif = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const run of sarif.runs || []) {
      const rules = ruleIndex(run);
      for (const result of run.results || []) {
        const ruleId = result.ruleId || (result.rule && result.rule.id) || 'unknown-rule';
        const severity = severityOf(rules.get(ruleId));
        findings.push({
          ruleId,
          severity,
          message: (result.message && result.message.text) || '',
          location: locationOf(result),
        });
      }
    }
  }
  return findings;
}

function report(lines) {
  const text = lines.join('\n');
  process.stdout.write(`${text}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  }
}

const files = sarifFiles(resultsDir);
if (files.length === 0) {
  console.error(`No SARIF files found in "${resultsDir}". CodeQL did not produce results.`);
  process.exit(1);
}

const findings = collectFindings(files);
const blocking = findings.filter((f) => f.severity !== null && f.severity >= threshold);
const counts = BANDS.reduce((acc, band) => Object.assign(acc, { [band.name]: 0 }), {});
let unrated = 0;
for (const finding of findings) {
  if (finding.severity === null) {
    unrated += 1;
  } else {
    counts[bandOf(finding.severity)] += 1;
  }
}

const summary = [
  '## CodeQL results',
  '',
  `Threshold: fail on security-severity >= ${threshold.toFixed(1)}`,
  '',
  `Total findings: ${findings.length} ` +
    `(critical: ${counts.critical}, high: ${counts.high}, medium: ${counts.medium}, ` +
    `low: ${counts.low}, unrated: ${unrated})`,
];

if (blocking.length > 0) {
  summary.push('', `### ${blocking.length} finding(s) at or above the threshold`, '');
  for (const finding of blocking) {
    summary.push(`- \`${finding.ruleId}\` (${finding.severity.toFixed(1)}) at ${finding.location}`);
    summary.push(`  - ${finding.message}`);
  }
}

report(summary);

if (blocking.length > 0) {
  console.error(
    `\nFailing: ${blocking.length} CodeQL finding(s) at or above security-severity ${threshold.toFixed(1)}.`
  );
  process.exit(1);
}
