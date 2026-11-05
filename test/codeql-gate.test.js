const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const GATE = path.join(__dirname, '..', '.github', 'scripts', 'check-codeql-sarif.js');

// Mirrors the layout real CodeQL emits: rules live on tool.driver.rules with
// security-severity in properties, and results reference them by ruleId.
function writeSarif(dir, findings) {
	fs.mkdirSync(dir, { recursive: true });
	const sarif = {
		version: '2.1.0',
		runs: [
			{
				tool: {
					driver: {
						name: 'CodeQL',
						rules: findings.map(f => ({
							id: f.ruleId,
							properties: { 'security-severity': f.severity }
						}))
					}
				},
				results: findings.map(f => ({
					ruleId: f.ruleId,
					message: { text: f.message },
					locations: [
						{
							physicalLocation: {
								artifactLocation: { uri: f.file },
								region: { startLine: f.line }
							}
						}
					]
				}))
			}
		]
	};
	fs.writeFileSync(path.join(dir, 'javascript.sarif'), JSON.stringify(sarif));
}

function runGate(dir) {
	try {
		const stdout = execFileSync('node', [GATE, dir], { encoding: 'utf8' });
		return { exitCode: 0, stdout };
	} catch (err) {
		return { exitCode: err.status, stdout: err.stdout || '', stderr: err.stderr || '' };
	}
}

describe('CodeQL severity gate', () => {
	let workdir;

	beforeEach(() => {
		workdir = fs.mkdtempSync(path.join(os.tmpdir(), 'codeql-gate-'));
	});

	afterEach(() => {
		fs.rmSync(workdir, { recursive: true, force: true });
	});

	it('fails on a high-severity finding', () => {
		const dir = path.join(workdir, 'results');
		writeSarif(dir, [
			{
				ruleId: 'js/command-line-injection',
				severity: '9.8',
				message: 'This command line depends on a user-provided value.',
				file: 'app.js',
				line: 24
			}
		]);

		const result = runGate(dir);

		expect(result.exitCode).toBe(1);
		expect(result.stdout).toContain('js/command-line-injection');
		expect(result.stdout).toContain('1 finding(s) at or above the threshold');
	});

	it('passes when findings are below the threshold', () => {
		const dir = path.join(workdir, 'results');
		writeSarif(dir, [
			{
				ruleId: 'js/incomplete-sanitization',
				severity: '5.0',
				message: 'This replaces only the first occurrence.',
				file: 'public/script.js',
				line: 7
			}
		]);

		const result = runGate(dir);

		expect(result.exitCode).toBe(0);
		expect(result.stdout).toContain('medium: 1');
		expect(result.stdout).not.toContain('at or above the threshold');
	});

	it('fails when no SARIF results are present', () => {
		const result = runGate(path.join(workdir, 'does-not-exist'));

		expect(result.exitCode).toBe(1);
		expect(result.stderr).toContain('No SARIF files found');
	});

	// The policy is "at or above 7.0", so the boundary itself must block.
	it('fails on a finding exactly at the threshold', () => {
		const dir = path.join(workdir, 'results');
		writeSarif(dir, [
			{
				ruleId: 'js/missing-rate-limiting',
				severity: '7.0',
				message: 'This route handler is not rate-limited.',
				file: 'app.js',
				line: 18
			}
		]);

		expect(runGate(dir).exitCode).toBe(1);
	});
});
