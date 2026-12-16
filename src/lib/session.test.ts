import { describe, expect, it } from 'vitest'
import type { DecisionAction, Profile, ScannedFile } from '../types'
import { xpForTrash } from './format'
import { deriveSession, summariseCommit } from './session'

const MB = 1024 * 1024

function makeFile(name: string, size: number): ScannedFile {
  return {
    id: name,
    path: `C:\\Users\\me\\Downloads\\${name}`,
    name,
    extension: 'bin',
    category: 'other',
    size,
    modifiedAt: 1_000,
    ageDays: 40,
    duplicateCount: 1,
    score: 50,
    reasons: [],
    folderName: 'Downloads',
    relativePath: name,
    rootName: 'Downloads',
    isFolder: false,
  }
}

function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    xp: 0,
    totalTrashed: 0,
    totalBytes: 0,
    bestCombo: 0,
    dayStreak: 0,
    lastCleanDate: null,
    todayDate: null,
    todayTrashed: 0,
    todayBytes: 0,
    soundOn: true,
    ...overrides,
  }
}

const startedAt = 1_700_000_000_000

describe('deriveSession', () => {
  const queue = [makeFile('a.bin', 10 * MB), makeFile('b.bin', 20 * MB), makeFile('c.bin', 30 * MB)]

  it('counts keeps and trash marks separately', () => {
    const decisions: DecisionAction[] = ['trash', 'keep', 'trash']
    const { session, combo } = deriveSession(queue, decisions, startedAt)

    expect(session.trashed).toBe(2)
    expect(session.kept).toBe(1)
    expect(session.reviewed).toBe(3)
    expect(session.bytes).toBe(40 * MB)
    expect(combo).toBe(1)
  })

  it('breaks the combo on a keep', () => {
    const { session, combo } = deriveSession(queue, ['trash', 'trash', 'keep'], startedAt)
    expect(session.bestCombo).toBe(2)
    expect(combo).toBe(0)
  })

  it('awards XP per trashed file using the running combo', () => {
    const { session } = deriveSession(queue, ['trash', 'trash'], startedAt)
    expect(session.xp).toBe(xpForTrash(10 * MB, 1) + xpForTrash(20 * MB, 2))
  })

  it('ignores decisions without a matching file', () => {
    const { session } = deriveSession([queue[0]], ['trash', 'trash'], startedAt)
    expect(session.reviewed).toBe(1)
    expect(session.trashed).toBe(1)
  })
})

describe('summariseCommit', () => {
  const queue = [makeFile('a.bin', 10 * MB), makeFile('b.bin', 20 * MB), makeFile('c.bin', 30 * MB)]

  it('only awards XP for items the main process actually removed', () => {
    const decisions: DecisionAction[] = ['trash', 'keep', 'trash']
    const succeeded = new Set([queue[0].path])
    const { session, profile } = summariseCommit({
      queue,
      decisions,
      succeeded,
      profile: makeProfile(),
      startedAt,
    })

    expect(session.trashed).toBe(1)
    expect(session.kept).toBe(1)
    expect(session.reviewed).toBe(3)
    expect(session.bytes).toBe(10 * MB)
    expect(session.xp).toBe(xpForTrash(10 * MB, 1))
    expect(profile.totalTrashed).toBe(1)
    expect(profile.totalBytes).toBe(10 * MB)
  })

  it('keeps the combo going across consecutive removals', () => {
    const decisions: DecisionAction[] = ['trash', 'trash', 'trash']
    const succeeded = new Set(queue.map((file) => file.path))
    const { session, profile } = summariseCommit({
      queue,
      decisions,
      succeeded,
      profile: makeProfile(),
      startedAt,
    })

    expect(session.bestCombo).toBe(3)
    expect(profile.bestCombo).toBe(3)
    expect(session.xp).toBe(
      xpForTrash(10 * MB, 1) + xpForTrash(20 * MB, 2) + xpForTrash(30 * MB, 3),
    )
  })

  it('keeps an existing best combo record', () => {
    const decisions: DecisionAction[] = ['trash']
    const { profile } = summariseCommit({
      queue: [queue[0]],
      decisions,
      succeeded: new Set([queue[0].path]),
      profile: makeProfile({ bestCombo: 9 }),
      startedAt,
    })
    expect(profile.bestCombo).toBe(9)
  })

  it('reports nothing removed when every delete failed', () => {
    const decisions: DecisionAction[] = ['trash', 'trash']
    const { session, profile } = summariseCommit({
      queue,
      decisions,
      succeeded: new Set(),
      profile: makeProfile({ xp: 100 }),
      startedAt,
    })

    expect(session.trashed).toBe(0)
    expect(session.xp).toBe(0)
    expect(profile.xp).toBe(100)
    expect(profile.totalTrashed).toBe(0)
  })

  it('counts keeps even when nothing was deleted', () => {
    const { session } = summariseCommit({
      queue,
      decisions: ['keep', 'keep'],
      succeeded: new Set(),
      profile: makeProfile(),
      startedAt,
    })
    expect(session.kept).toBe(2)
    expect(session.reviewed).toBe(2)
  })
})
