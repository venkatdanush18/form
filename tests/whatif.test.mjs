import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES, guessFor, ruleFor } from '../src/whatif/rules.js';

test('the stated power of every formula is what the formula gives', () => {
  for (const rule of RULES) {
    const factor = rule.out(rule.to, 'car')[0][1] / rule.out(rule.from, 'car')[0][1];
    assert.ok(Math.abs(factor / (rule.to / rule.from) ** rule.power - 1) < 0.001, rule.change);
    for (const value of [rule.from, rule.to]) assert.ok(value >= rule.min && value <= rule.max, rule.change);
    const { right, options } = guessFor(rule);
    assert.equal(new Set(options).size, 4);
    assert.ok(options.includes(right));
  }
});

test('a formula is used only for the object it is about', () => {
  for (const [name, change] of [['wind turbine', 'Wind speed'], ['V8 engine', 'Engine speed'], ['ferarri car', 'Speed'], ['human heart', 'Heart rate'], ['ceiling fan', 'Fan speed'], ['jcb', 'Width of the big piston']]) assert.equal(ruleFor(name)?.change, change, name);
  for (const name of ['jet engine', 'fire engine', 'bicycle pump', 'carrot', 'security camera', 'Taj Mahal', 'toy car', 'steam engine']) assert.equal(ruleFor(name), null, name);
  assert.equal(ruleFor('V8 engine').out(1500, 'V8 engine')[0][1], 100);
});
