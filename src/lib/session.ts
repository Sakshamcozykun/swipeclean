import type { DecisionAction, Profile, ScannedFile, SessionStats } from '../types'
import { xpForTrash } from './format'
import { applyTrashToProfile } from './storage'

/**
 * Replays staged decisions to keep stats, combo, and pending XP consistent
 * while the user swipes back and forth.
 */
export function deriveSession(
  queue: ScannedFile[],
  decisions: DecisionAction[],
  startedAt: number,
): { session: SessionStats; combo: number } {
  let combo = 0
  let bestCombo = 0
  let trashed = 0
  let kept = 0
  let bytes = 0
  let xp = 0
  let reviewed = 0

  for (let position = 0; position < decisions.length; position += 1) {
    const decision = decisions[position]
    const file = queue[position]
    if (!decision || !file) continue
    reviewed += 1

    if (decision === 'keep') {
      kept += 1
      combo = 0
      continue
    }

    trashed += 1
    bytes += file.size
    combo += 1
    bestCombo = Math.max(bestCombo, combo)
    xp += xpForTrash(file.size, combo)
  }

  return {
    session: {
      trashed,
      kept,
      bytes,
      xp,
      reviewed,
      bestCombo,
      startedAt,
    },
    combo,
  }
}

export interface CommitSummary {
  session: SessionStats
  profile: Profile
}

/**
 * Folds a finished sprint into final stats and the updated profile. Only
 * trash marks the main process reports as removed are counted, so a file that
 * could not be deleted never awards XP.
 */
export function summariseCommit({
  queue,
  decisions,
  succeeded,
  profile,
  startedAt,
}: {
  queue: ScannedFile[]
  decisions: DecisionAction[]
  succeeded: Set<string>
  profile: Profile
  startedAt: number
}): CommitSummary {
  let nextProfile = profile
  let comboRun = 0
  let bestCombo = 0
  let trashed = 0
  let kept = 0
  let bytes = 0
  let xp = 0
  let reviewed = 0

  for (let position = 0; position < decisions.length; position += 1) {
    const decision = decisions[position]
    const file = queue[position]
    if (!decision || !file) continue
    reviewed += 1

    if (decision === 'keep') {
      kept += 1
      comboRun = 0
      continue
    }
    if (!succeeded.has(file.path)) continue

    comboRun += 1
    bestCombo = Math.max(bestCombo, comboRun)
    const gain = xpForTrash(file.size, comboRun)
    xp += gain
    trashed += 1
    bytes += file.size
    nextProfile = applyTrashToProfile(nextProfile, file.size, gain)
  }

  nextProfile = {
    ...nextProfile,
    bestCombo: Math.max(nextProfile.bestCombo, bestCombo),
  }

  return {
    session: {
      trashed,
      kept,
      bytes,
      xp,
      reviewed,
      bestCombo,
      startedAt,
    },
    profile: nextProfile,
  }
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
