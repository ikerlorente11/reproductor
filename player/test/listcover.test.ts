// node --experimental-strip-types test/listcover.test.ts
// A list without a picture of its own shows a mix of what it has: random, but the same all day for the same list.
import assert from 'node:assert/strict'
import { coversOf, mixOf } from '../src/lib/listcover.ts'

const six = ['a', 'b', 'c', 'd', 'e', 'f']
assert.deepEqual(mixOf([], 'list:1'), [])
assert.deepEqual(mixOf(undefined, 'list:1'), [])
assert.deepEqual(mixOf([null, 'a', 'a'], 'list:1'), ['a'])
// two or three: four tiles all the same, crosswise
const two = mixOf(['a', 'b'], 'list:1', 100)
assert.equal(two.length, 4)
assert.equal(two[0], two[3]); assert.equal(two[1], two[2]); assert.notEqual(two[0], two[1])
const three = mixOf(['a', 'b', 'c'], 'list:1', 100)
assert.equal(three.length, 4); assert.equal(new Set(three).size, 3); assert.equal(three[0], three[3])
// four of them, each once; the same for the same list and day
const mix = mixOf(six, 'list:1', 100)
assert.equal(mix.length, 4); assert.equal(new Set(mix).size, 4)
assert.deepEqual(mixOf(six, 'list:1', 100), mix)
// another day, or another list, another mix (most of the time)
const days = new Set(Array.from({ length: 10 }, (_, d) => mixOf(six, 'list:1', d).join()))
assert.ok(days.size > 3, `${days.size} mixes in 10 days`)
assert.ok(Array.from({ length: 10 }, (_, i) => mixOf(six, `list:${i}`, 100).join()).some((m) => m !== mix.join()))
// the covers of songs, each once
assert.deepEqual(coversOf([{ cover: 'x' }, { cover: null }, { cover: 'x' }, {}, { cover: 'y' }]), ['x', 'y'])
console.log('listcover: ok')
