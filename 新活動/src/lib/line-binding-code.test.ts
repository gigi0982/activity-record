import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generateLineBindingCode, parseLineBindingCodeInput, LINE_BINDING_CODE_LENGTH } from './line-binding-code';

describe('line binding code', () => {
  it('generates a 6-digit numeric code', () => {
    const code = generateLineBindingCode();
    assert.equal(code.length, LINE_BINDING_CODE_LENGTH);
    assert.match(code, /^\d{6}$/);
  });

  it('parses a plain 6-digit code', () => {
    assert.equal(parseLineBindingCodeInput('482913'), '482913');
  });

  it('strips spaces and dashes before validating', () => {
    assert.equal(parseLineBindingCodeInput('482-913'), '482913');
    assert.equal(parseLineBindingCodeInput('482 913'), '482913');
  });

  it('rejects text that is not exactly 6 digits', () => {
    assert.equal(parseLineBindingCodeInput('12345'), null);
    assert.equal(parseLineBindingCodeInput('1234567'), null);
    assert.equal(parseLineBindingCodeInput('王小明'), null);
    assert.equal(parseLineBindingCodeInput('我的id'), null);
    assert.equal(parseLineBindingCodeInput(''), null);
    assert.equal(parseLineBindingCodeInput(null), null);
    assert.equal(parseLineBindingCodeInput(undefined), null);
  });
});
