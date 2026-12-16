import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  initialLineState,
  TokenMap,
  tokenizeLine,
} from '../src/tokenizeJson.js'

const tokenize = (source) => {
  let state = structuredClone(initialLineState)
  return source.split('\n').map((line) => {
    state = tokenizeLine(line, state)
    let offset = 0
    for (let index = 0; index < state.tokens.length; index += 2) {
      assert.ok(TokenMap[state.tokens[index]])
      offset += state.tokens[index + 1]
    }
    assert.equal(offset, line.length)
    const { embeddedLanguage, embeddedLanguageStart, embeddedLanguageEnd } =
      state
    return {
      embeddedLanguage,
      embedded: embeddedLanguage
        ? line.slice(embeddedLanguageStart, embeddedLanguageEnd)
        : '',
    }
  })
}

const getEmbedded = (source) => {
  return tokenize(source).map((line) =>
    line.embeddedLanguage ? `${line.embeddedLanguage}:${line.embedded}` : '',
  )
}

test('embeds shellscript in top-level scripts values', () => {
  const source = `{
  "name": "node",
  "scripts": {
    "build": "node packages/build/src/build.ts",
    "lint": "eslint . && prettier --check .",
    "empty": "",
    "type-check": "tsc -b"
  },
  "version": "node"
}`
  assert.deepEqual(getEmbedded(source), [
    '',
    '',
    '',
    'shellscript:node packages/build/src/build.ts',
    'shellscript:eslint . && prettier --check .',
    'shellscript:',
    'shellscript:tsc -b',
    '',
    '',
    '',
  ])
})

test('does not embed values outside of a scripts object', () => {
  const source = `{
  "name": "test",
  "description": "node packages/build/src/build.ts",
  "dependencies": {
    "node": "^1.0.0"
  }
}`
  assert.deepEqual(getEmbedded(source), ['', '', '', '', '', '', ''])
})

test('does not embed nested scripts objects', () => {
  const source = `{
  "config": {
    "scripts": {
      "build": "node build.js"
    }
  },
  "items": [
    {
      "scripts": {
        "build": "node build.js"
      }
    }
  ]
}`
  assert.ok(getEmbedded(source).every((line) => line === ''))
})

test('does not embed nested values inside scripts', () => {
  const source = `{
  "scripts": {
    "nested": {
      "build": "node build.js"
    },
    "list": ["node build.js"],
    "after": "node after.js"
  }
}`
  assert.deepEqual(getEmbedded(source), [
    '',
    '',
    '',
    '',
    '',
    '',
    'shellscript:node after.js',
    '',
    '',
  ])
})

test('handles scripts object starting on another line', () => {
  const source = `{
  "scripts"
  :
  {
    "build": "node build.js"
  }
}`
  assert.deepEqual(getEmbedded(source), [
    '',
    '',
    '',
    '',
    'shellscript:node build.js',
    '',
    '',
  ])
})

test('keeps escaped quotes inside the embedded range', () => {
  const source = `{
  "scripts": {
    "echo": "echo \\"hello world\\" && node build.js"
  }
}`
  assert.deepEqual(getEmbedded(source), [
    '',
    '',
    'shellscript:echo \\"hello world\\" && node build.js',
    '',
    '',
  ])
})

test('embeds only the first script value on a single line', () => {
  const source = `{"scripts": {"build": "node build.js", "test": "node --test"}, "name": "x"}`
  assert.deepEqual(getEmbedded(source), ['shellscript:node build.js'])
})

test('stops embedding after the scripts object closes', () => {
  const source = `{"scripts": {"build": "node build.js"}}
{"name": "node build.js"}`
  assert.deepEqual(getEmbedded(source), ['shellscript:node build.js', ''])
})

test('does not mutate the previous line state', () => {
  const first = tokenizeLine('{', structuredClone(initialLineState))
  const stackBefore = [...first.stack]
  tokenizeLine('  "scripts": {', first)
  assert.deepEqual(first.stack, stackBefore)
})
