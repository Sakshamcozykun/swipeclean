import { useEffect, useRef, useState } from 'react'
import type { Profile, ScanSettings } from '../types'
import {
  loadFolders,
  loadProfile,
  loadSettings,
  rollDailyProfile,
  saveFolders,
  saveProfile,
  saveSettings,
} from '../lib/storage'
import { setSoundEnabled } from '../lib/sound'

/**
 * Owns the persisted profile, folder list and scan settings. Everything here
 * is written to localStorage on change, so the app always reopens where the
 * user left off.
 */
export function useProfileState() {
  const [folders, setFolders] = useState<string[]>(() => loadFolders())
  const [profile, setProfile] = useState<Profile>(() => loadProfile())
  const [settings, setSettings] = useState<ScanSettings>(() => loadSettings())
  const profileRef = useRef(profile)

  useEffect(() => {
    saveFolders(folders)
  }, [folders])

  useEffect(() => {
    profileRef.current = profile
    saveProfile(profile)
  }, [profile])

  useEffect(() => {
    saveSettings(settings)
  }, [settings])

  useEffect(() => {
    setSoundEnabled(profile.soundOn)
  }, [profile.soundOn])

  // The streak is date-based, so it can roll over while the window stays open.
  useEffect(() => {
    const timer = window.setInterval(() => {
      setProfile((current) => rollDailyProfile(current))
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  return { folders, setFolders, profile, setProfile, settings, setSettings, profileRef }
}
