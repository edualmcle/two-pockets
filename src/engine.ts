import type { Data } from './types'
import { SyncError, type Remote } from './github'
import { merge, same } from './merge'

/** What the engine needs from the store. Reads must return the latest state. */
export interface Side {
  data: () => Data | null
  base: () => Data | null
  apply: (data: Data | null, base: Data) => void
  parse: (raw: unknown) => Data
}

/** Brings both sides to the same content. Retries when another device writes at the same moment. */
export const syncOnce = async (side: Side, remote: Remote) => {
  for (let attempt = 0; attempt < 5; attempt++) {
    const file = await remote.get()
    let theirs: Data | null = null
    if (file) {
      try { theirs = side.parse(JSON.parse(file.text)) } catch { throw new SyncError('The synced file is damaged or from a newer version of the app. Nothing was changed.') }
    }
    // No waiting between reading the local state and applying the merge, so no edit can slip in between.
    const local = side.data()
    const mine = local?.sample ? null : local
    if (!mine) {
      if (theirs) side.apply(theirs, theirs)
      return
    }
    const merged = theirs ? merge(side.base(), mine, theirs) : mine
    if (theirs) side.apply(same(merged, mine) ? mine : merged, theirs)
    if (theirs && same(merged, theirs)) return
    try {
      await remote.put(JSON.stringify(merged, null, 1), file?.sha)
    } catch (e) {
      if (e instanceof SyncError && e.kind === 'conflict') continue
      throw e
    }
    side.apply(side.data(), merged)
    return
  }
  throw new SyncError('Other devices keep changing the data. The app will try again.', 'offline')
}
