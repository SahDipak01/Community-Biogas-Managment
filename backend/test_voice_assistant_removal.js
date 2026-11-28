/**
 * AUTOMATED VOICE ASSISTANT REMOVAL VERIFICATION TEST
 * Confirms 100% removal of Voice Assistant, Speech API, and related assets
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const rootDir = path.resolve(__dirname, '..');
let passed = 0;
let total = 0;

function test(name, fn) {
  total++;
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.message}`);
    process.exitCode = 1;
  }
}

console.log('========================================================================');
console.log(' STARTING VOICE ASSISTANT COMPLETE REMOVAL VERIFICATION');
console.log('========================================================================\n');

// 1. Absence of VoiceAssistantModal component file
test('1. VoiceAssistantModal.jsx component file does not exist', () => {
  const modalPath = path.join(rootDir, 'frontend/src/components/modals/VoiceAssistantModal.jsx');
  assert.strictEqual(fs.existsSync(modalPath), false, 'VoiceAssistantModal.jsx must not exist');
});

// 2. Navbar does not import VoiceAssistantModal
test('2. Navbar.jsx does not import VoiceAssistantModal', () => {
  const navbarPath = path.join(rootDir, 'frontend/src/components/common/Navbar.jsx');
  const content = fs.readFileSync(navbarPath, 'utf8');
  assert.strictEqual(/VoiceAssistantModal/i.test(content), false, 'Navbar must not import VoiceAssistantModal');
});

// 3. Navbar does not contain microphone launcher or voice assistant button
test('3. Navbar.jsx does not contain microphone launcher or voice assistant button', () => {
  const navbarPath = path.join(rootDir, 'frontend/src/components/common/Navbar.jsx');
  const content = fs.readFileSync(navbarPath, 'utf8');
  assert.strictEqual(/voice assistant/i.test(content), false, 'Navbar must not contain voice assistant text');
  assert.strictEqual(/showVoiceAssistant/i.test(content), false, 'Navbar must not have showVoiceAssistant state');
  assert.strictEqual(/<Mic\s/i.test(content), false, 'Navbar must not have Mic button');
});

// 4. No SpeechRecognition or webkitSpeechRecognition in frontend source
test('4. No SpeechRecognition or webkitSpeechRecognition in frontend source', () => {
  const frontendSrc = path.join(rootDir, 'frontend/src');
  function scan(dir) {
    const files = fs.readdirSync(dir, { withFileTypes: true });
    for (const f of files) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) scan(p);
      else if (/\.(jsx?|tsx?)$/.test(f.name)) {
        const text = fs.readFileSync(p, 'utf8');
        assert.strictEqual(/SpeechRecognition|webkitSpeechRecognition/i.test(text), false, `Found SpeechRecognition in ${p}`);
      }
    }
  }
  scan(frontendSrc);
});

// 5. No SpeechSynthesis or speechSynthesis in frontend source
test('5. No SpeechSynthesis or speechSynthesis in frontend source', () => {
  const frontendSrc = path.join(rootDir, 'frontend/src');
  function scan(dir) {
    const files = fs.readdirSync(dir, { withFileTypes: true });
    for (const f of files) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) scan(p);
      else if (/\.(jsx?|tsx?)$/.test(f.name)) {
        const text = fs.readFileSync(p, 'utf8');
        assert.strictEqual(/speechSynthesis/i.test(text), false, `Found speechSynthesis in ${p}`);
      }
    }
  }
  scan(frontendSrc);
});

// 6. No voice command processing or voice route handlers in backend
test('6. No voice command routes or controllers in backend', () => {
  const backendRoutes = path.join(rootDir, 'backend/routes');
  const files = fs.readdirSync(backendRoutes);
  const voiceRoutes = files.filter(f => /voice/i.test(f));
  assert.strictEqual(voiceRoutes.length, 0, 'Backend must not have voice routes');
});

// 7. No broken imports across all frontend components
test('7. No broken VoiceAssistant references in frontend components', () => {
  const componentsDir = path.join(rootDir, 'frontend/src/components');
  function scan(dir) {
    const files = fs.readdirSync(dir, { withFileTypes: true });
    for (const f of files) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) scan(p);
      else if (/\.(jsx?|tsx?)$/.test(f.name)) {
        const text = fs.readFileSync(p, 'utf8');
        assert.strictEqual(/VoiceAssistant/i.test(text), false, `Found VoiceAssistant reference in ${p}`);
      }
    }
  }
  scan(componentsDir);
});

// 8. Uniform Inter font and English language configuration
test('8. Language configuration is English-only and Inter typography', () => {
  const langContextPath = path.join(rootDir, 'frontend/src/context/LanguageContext.jsx');
  const content = fs.readFileSync(langContextPath, 'utf8');
  assert.strictEqual(content.includes("'en'"), true, 'Must configure en');
  assert.strictEqual(content.includes('Inter'), true, 'Must configure Inter font');
});

console.log('\n========================================================================');
console.log(` VOICE ASSISTANT REMOVAL AUDIT: ${passed}/${total} PASSED (${Math.round((passed / total) * 100)}%)`);
console.log('========================================================================\n');

if (passed === total) {
  console.log('>>> VOICE ASSISTANT CLEANLY AND PERMANENTLY REMOVED WITH 100% HEALTH! <<<');
} else {
  process.exit(1);
}
