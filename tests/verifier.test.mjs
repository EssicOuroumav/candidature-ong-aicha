// t1 : la vérification complète réussit quand tout est vert et échoue dès qu'un test casse.
// On copie verifier.sh dans un dossier temporaire avec de faux tests (pas d'appel récursif au vrai dépôt).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { RACINE } from "./outils/navigateur.mjs";

function lancerAvec(corpsTest) {
  const d = mkdtempSync(join(tmpdir(), "verif-"));
  try {
    mkdirSync(join(d, ".claude"));
    mkdirSync(join(d, "tests"));
    copyFileSync(join(RACINE, ".claude/verifier.sh"), join(d, ".claude/verifier.sh"));
    writeFileSync(join(d, "tests/a.test.mjs"), `import { test } from "node:test"; import assert from "node:assert/strict"; test("x", () => { ${corpsTest} });`);
    // Sans NODE_TEST_CONTEXT : sinon le node --test imbriqué se comporte en sous-processus et sort toujours avec 0.
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    return spawnSync("bash", [join(d, ".claude/verifier.sh")], { encoding: "utf8", timeout: 60000, env });
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
}

test("verifier.sh : code 0 quand tous les tests passent", () => {
  const r = lancerAvec("assert.equal(1, 1);");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /VERIFICATION OK/);
});

test("verifier.sh : code différent de 0 quand un test échoue", () => {
  const r = lancerAvec("assert.equal(1, 2);");
  assert.notEqual(r.status, 0);
  assert.doesNotMatch(r.stdout, /VERIFICATION OK/);
});

test("verifier.sh lance tous les fichiers tests/*.test.mjs (dont le contrôle des secrets)", () => {
  const v = readFileSync(join(RACINE, ".claude/verifier.sh"), "utf8");
  assert.match(v, /node --test[^\n]*tests\/\*\.test\.mjs/);
  assert.match(readFileSync(join(RACINE, "tests/secrets.test.mjs"), "utf8"), /aucun secret/);
});
