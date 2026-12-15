import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  encodeContentDisposition,
  sanitizeFilename,
  hasNonASCII,
  getSafeDownloadFilename
} from '../src/lib/filename-encoder.ts'

describe('filename-encoder', () => {
  describe('encodeContentDisposition', () => {
    it('should encode Vietnamese filename correctly', () => {
      const result = encodeContentDisposition('bắt cóc.srt')
      assert.ok(result.includes('attachment'))
      assert.ok(result.includes('filename='))
      assert.ok(result.includes('filename*=UTF-8'))
      assert.ok(result.includes('b%E1%BA%AFt'))
    })

    it('should encode Czech filename correctly', () => {
      const result = encodeContentDisposition('příliš žluťoučký kůň.srt')
      assert.ok(result.includes('attachment'))
      assert.ok(result.includes('filename*=UTF-8'))
    })

    it('should handle ASCII filename without issues', () => {
      const result = encodeContentDisposition('simple_file.srt')
      assert.ok(result.includes('attachment'))
      assert.ok(result.includes('filename="simple_file.srt"'))
    })

    it('should handle Chinese characters', () => {
      const result = encodeContentDisposition('字幕文件.srt')
      assert.ok(result.includes('attachment'))
      assert.ok(result.includes('filename*=UTF-8'))
    })

    it('should handle Arabic characters', () => {
      const result = encodeContentDisposition('ترجمة.srt')
      assert.ok(result.includes('attachment'))
      assert.ok(result.includes('filename*=UTF-8'))
    })
  })

  describe('sanitizeFilename', () => {
    it('should remove dangerous characters', () => {
      const result = sanitizeFilename('file<>:"/\\|?*.srt')
      assert.ok(!result.includes('<'))
      assert.ok(!result.includes('>'))
      assert.ok(!result.includes(':'))
      assert.ok(!result.includes('"'))
      assert.ok(!result.includes('/'))
      assert.ok(!result.includes('\\'))
      assert.ok(!result.includes('|'))
      assert.ok(!result.includes('?'))
      assert.ok(!result.includes('*'))
    })

    it('should preserve Vietnamese characters', () => {
      const result = sanitizeFilename('bắt cóc.srt')
      assert.equal(result, 'bắt cóc.srt')
    })

    it('should remove leading/trailing dots and spaces', () => {
      const result = sanitizeFilename('  ...file.srt...  ')
      assert.equal(result, 'file.srt')
    })

    it('should limit length to 255 characters', () => {
      const longName = 'a'.repeat(300) + '.srt'
      const result = sanitizeFilename(longName)
      assert.ok(result.length <= 255)
    })
  })

  describe('hasNonASCII', () => {
    it('should detect Vietnamese characters', () => {
      assert.equal(hasNonASCII('bắt cóc.srt'), true)
    })

    it('should detect Czech characters', () => {
      assert.equal(hasNonASCII('příliš.srt'), true)
    })

    it('should return false for ASCII-only', () => {
      assert.equal(hasNonASCII('simple_file.srt'), false)
    })

    it('should detect emoji', () => {
      assert.equal(hasNonASCII('file 🎬.srt'), true)
    })
  })

  describe('getSafeDownloadFilename', () => {
    it('should preserve safe Vietnamese filename', () => {
      const result = getSafeDownloadFilename('bắt cóc.srt')
      assert.equal(result, 'bắt cóc.srt')
    })

    it('should sanitize dangerous characters', () => {
      const result = getSafeDownloadFilename('file<test>.srt')
      assert.ok(!result.includes('<'))
      assert.ok(!result.includes('>'))
    })

    it('should return default for empty filename', () => {
      const result = getSafeDownloadFilename('')
      assert.equal(result, 'download.srt')
    })

    it('should return default for filename with only dangerous chars', () => {
      const result = getSafeDownloadFilename('<<<>>>')
      assert.equal(result, 'download.srt')
    })
  })
})

