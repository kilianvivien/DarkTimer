import React, { useEffect, useId, useRef, useState } from 'react';
import { ArchiveIcon, ArrowLeftIcon, BellIcon, ChevronDownIcon, ChevronRightIcon, ExternalLinkIcon, EyeIcon, EyeOffIcon, SaveIcon, ShieldIcon, SparkIcon, TankIcon, VolumeIcon } from './icons';
import { motion, AnimatePresence } from 'motion/react';
import {
  AIProvider,
  AgitationFlashMode,
  ApiKeyPersistenceMode,
  AppTheme,
  PhaseCountdown,
  UserSettings,
} from '../services/settings';
import { reveal, pageVariants } from '../lib/motion';
import { cn } from '../lib/utils';
import { BackupSection } from './BackupSection';
import { DurationInput } from './DurationInput';
import { OptionCards } from './OptionCards';
import { PageHeader } from './PageHeader';
import { lockScreenSupported } from '../hooks/useLockScreen';
import { SafelightIcon } from './SafelightIcon';
import { Segmented } from './Segmented';
import { Switch } from './Switch';
import { TemperatureInput } from './TemperatureInput';
import { notificationsSupported, notificationPermission, requestNotificationPermission } from '../services/notifications';

export interface SettingsSaveRequest {
  settings: UserSettings;
  apiKeys: Record<AIProvider, string>;
  apiKeysChanged: boolean;
  passphrase: string;
  confirmPassphrase: string;
}

interface SettingsMenuProps {
  apiKeys: Record<AIProvider, string>;
  hasEncryptedApiKeys: boolean;
  isVaultLocked: boolean;
  onClearHistory: () => Promise<void>;
  onClearAllData: () => Promise<void>;
  onForgetSavedKeys: (settings: UserSettings) => Promise<void>;
  onSettingsChange: (settings: UserSettings) => Promise<void>;
  onSave: (request: SettingsSaveRequest) => Promise<void>;
  onUnlockSavedKeys: (passphrase: string) => Promise<void>;
  sessionCount: number;
  settings: UserSettings;
}

interface DurationSettingFieldProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
}

type SettingsCategory = 'development' | 'display' | 'ai' | 'notifications' | 'data';

const DurationSettingField: React.FC<DurationSettingFieldProps> = ({ label, value, onChange }) => (
  <div className="space-y-1.5">
    <span className="field-label block">{label}</span>
    <DurationInput label={label} value={value} onChange={onChange} />
  </div>
);

interface CollapsibleSectionProps {
  title: string;
  hint?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}

const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({ title, hint, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();

  return (
    <div className="panel">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="press-feedback flex w-full items-center justify-between gap-4 p-4 text-left md:px-5"
        aria-expanded={open}
        aria-controls={contentId}
      >
        <span className="min-w-0">
          <span className="block font-semibold">{title}</span>
          {hint ? <span className="mt-0.5 block text-sm text-ui-gray">{hint}</span> : null}
        </span>
        <ChevronDownIcon
          size={20}
          className={cn('shrink-0 text-ui-gray transition-transform duration-300', open && 'rotate-180')}
        />
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div id={contentId} {...reveal}>
            <div className="space-y-4 px-4 pb-5 md:px-5">{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};

interface PreferenceToggleProps {
  checked: boolean;
  disabled?: boolean;
  label: string;
  description: string;
  onToggle: () => void;
}

const PreferenceToggle: React.FC<PreferenceToggleProps> = ({
  checked,
  disabled = false,
  label,
  description,
  onToggle,
}) => {
  const descriptionId = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <p className="font-semibold">{label}</p>
        <p id={descriptionId} className="mt-1 text-sm leading-relaxed text-ui-gray">{description}</p>
      </div>
      <Switch checked={checked} disabled={disabled} label={label} describedBy={descriptionId} onToggle={onToggle} />
    </div>
  );
};

function hasAnyApiKeys(apiKeys: Record<AIProvider, string>): boolean {
  return Boolean(apiKeys.gemini.trim() || apiKeys.mistral.trim());
}

export const SettingsMenu: React.FC<SettingsMenuProps> = ({
  apiKeys,
  hasEncryptedApiKeys,
  isVaultLocked,
  onClearHistory,
  onClearAllData,
  onForgetSavedKeys,
  onSettingsChange,
  onSave,
  onUnlockSavedKeys,
  sessionCount,
  settings: initialSettings,
}) => {
  const [settings, setSettings] = useState<UserSettings>(initialSettings);
  const [geminiApiKey, setGeminiApiKey] = useState(apiKeys.gemini);
  const [mistralApiKey, setMistralApiKey] = useState(apiKeys.mistral);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [showMistralKey, setShowMistralKey] = useState(false);
  const [securePassphrase, setSecurePassphrase] = useState('');
  const [securePassphraseConfirm, setSecurePassphraseConfirm] = useState('');
  const [unlockPassphrase, setUnlockPassphrase] = useState('');
  const [permissionStatus, setPermissionStatus] = useState(notificationPermission());
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [isForgettingKeys, setIsForgettingKeys] = useState(false);
  const [isClearingHistory, setIsClearingHistory] = useState(false);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [clearAllError, setClearAllError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [settingsError, setSettingsError] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [activeCategory, setActiveCategory] = useState<SettingsCategory | null>(null);
  const [hasNavigated, setHasNavigated] = useState(false);
  const vibrationSupported = typeof navigator !== 'undefined' && 'vibrate' in navigator;
  const testAudioContextRef = useRef<AudioContext | null>(null);

  const playTestBeep = () => {
    const AudioCtx =
      window.AudioContext ||
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) {
      return;
    }

    const ctx = testAudioContextRef.current ?? new AudioCtx();
    testAudioContextRef.current = ctx;

    void ctx.resume().then(() => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      // Same gain mapping the timer uses for its cues.
      gain.gain.setValueAtTime(0.02 + settings.cueVolume * 0.28, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    });
  };

  useEffect(() => {
    setSettings(initialSettings);
  }, [initialSettings]);

  useEffect(() => {
    setGeminiApiKey(apiKeys.gemini);
    setMistralApiKey(apiKeys.mistral);
  }, [apiKeys.gemini, apiKeys.mistral]);

  useEffect(() => {
    if (!isVaultLocked) {
      setUnlockError('');
      setUnlockPassphrase('');
    }
  }, [isVaultLocked]);

  useEffect(() => {
    if (sessionCount === 0) {
      setConfirmClearHistory(false);
    }
  }, [sessionCount]);

  const updateSettings = async (nextSettings: UserSettings) => {
    const previousSettings = settings;
    setSettings(nextSettings);
    setIsSavingSettings(true);
    setSettingsError('');

    try {
      await onSettingsChange(nextSettings);
    } catch (error) {
      setSettings(previousSettings);
      setSettingsError(error instanceof Error ? error.message : 'Settings could not be updated.');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleChange = <K extends keyof UserSettings>(field: K, value: UserSettings[K]) => {
    void updateSettings({ ...settings, [field]: value });
  };

  const handleRequestPermission = async () => {
    const result = await requestNotificationPermission();
    setPermissionStatus(result);
    if (result === 'granted') {
      await updateSettings({ ...settings, notificationsEnabled: true });
    }
  };

  const handleSave = async () => {
    const normalizedApiKeys = {
      gemini: geminiApiKey.trim(),
      mistral: mistralApiKey.trim(),
    };
    const apiKeysChanged =
      normalizedApiKeys.gemini !== apiKeys.gemini.trim() ||
      normalizedApiKeys.mistral !== apiKeys.mistral.trim();
    const shouldRequirePassphrase =
      settings.apiKeyPersistenceMode === 'encrypted' &&
      hasAnyApiKeys(normalizedApiKeys) &&
      (!hasEncryptedApiKeys || apiKeysChanged);

    if (settings.apiKeyPersistenceMode === 'encrypted') {
      if (shouldRequirePassphrase && !securePassphrase) {
        setSaveError('Enter a passphrase to securely remember your API keys on this device.');
        return;
      }

      if ((securePassphrase || securePassphraseConfirm) && securePassphrase !== securePassphraseConfirm) {
        setSaveError('Passphrase confirmation does not match.');
        return;
      }
    }

    setIsSaving(true);
    setSaveError('');

    try {
      await onSave({
        settings,
        apiKeys: normalizedApiKeys,
        apiKeysChanged,
        passphrase: securePassphrase,
        confirmPassphrase: securePassphraseConfirm,
      });
      setSecurePassphrase('');
      setSecurePassphraseConfirm('');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Settings could not be saved. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUnlock = async () => {
    if (!unlockPassphrase) {
      setUnlockError('Enter your passphrase to unlock the saved API keys.');
      return;
    }

    setIsUnlocking(true);
    setUnlockError('');

    try {
      await onUnlockSavedKeys(unlockPassphrase);
      setUnlockPassphrase('');
    } catch (error) {
      setUnlockError(error instanceof Error ? error.message : 'Saved keys could not be unlocked.');
    } finally {
      setIsUnlocking(false);
    }
  };

  const handleForgetSavedKeys = async () => {
    setIsForgettingKeys(true);
    setSaveError('');

    try {
      const nextSettings = {
        ...settings,
        apiKeyPersistenceMode: 'session' as ApiKeyPersistenceMode,
      };

      await onForgetSavedKeys(nextSettings);
      setSettings(nextSettings);
      setGeminiApiKey('');
      setMistralApiKey('');
      setSecurePassphrase('');
      setSecurePassphraseConfirm('');
      setUnlockPassphrase('');
      setUnlockError('');
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Saved keys could not be forgotten.');
    } finally {
      setIsForgettingKeys(false);
    }
  };

  const handleClearHistory = async () => {
    setIsClearingHistory(true);
    setHistoryError('');

    try {
      await onClearHistory();
      setConfirmClearHistory(false);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Session history could not be cleared.');
    } finally {
      setIsClearingHistory(false);
    }
  };

  const handleClearAllData = async () => {
    setIsClearingAll(true);
    setClearAllError('');

    try {
      await onClearAllData();
      window.location.reload();
    } catch (error) {
      setClearAllError(error instanceof Error ? error.message : 'App data could not be cleared.');
      setIsClearingAll(false);
    }
  };

  const openCategory = (category: SettingsCategory) => {
    setHasNavigated(true);
    setActiveCategory(category);
    window.scrollTo({ top: 0 });
  };

  const closeCategory = () => {
    setActiveCategory(null);
    window.scrollTo({ top: 0 });
  };

  const categoryDetails: Record<SettingsCategory, { title: string; description: string }> = {
    development: {
      title: 'Development',
      description: 'Default process timings, temperatures, chemistry tracking, and phase flow.',
    },
    display: {
      title: 'Display',
      description: 'Choose the screen theme used in normal light and in the darkroom.',
    },
    ai: {
      title: 'AI & API Keys',
      description: 'Recipe-search provider, key storage, and secure access.',
    },
    notifications: {
      title: 'Alerts & Cues',
      description: 'Notifications, sound, screen flash, and vibration during a timer.',
    },
    data: {
      title: 'History & Data',
      description: 'Review local storage and remove session history or app data.',
    },
  };

  const categoryIndex: Array<{
    id: SettingsCategory;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    summary: string;
  }> = [
    {
      id: 'development',
      icon: TankIcon,
      summary: `${settings.defaultBwTempC}°C B&W · ${settings.defaultColorTempC}°C color`,
    },
    {
      id: 'display',
      icon: SafelightIcon,
      summary: settings.theme === 'safelight' ? 'Safelight theme' : 'Standard dark theme',
    },
    {
      id: 'ai',
      icon: SparkIcon,
      summary: `${settings.aiProvider === 'gemini' ? 'Gemini' : 'Mistral'} · ${hasAnyApiKeys(apiKeys) ? 'Key configured' : 'No API key'}`,
    },
    {
      id: 'notifications',
      icon: BellIcon,
      summary: settings.notificationsEnabled ? 'Notifications enabled' : 'Notifications off',
    },
    {
      id: 'data',
      icon: ArchiveIcon,
      summary: `${sessionCount} saved session${sessionCount === 1 ? '' : 's'}`,
    },
  ];

  return (
    <motion.div
      key={activeCategory ?? 'index'}
      custom={activeCategory ? 1 : -1}
      variants={pageVariants}
      // Not on first render: the page transition already covers that.
      initial={hasNavigated ? 'enter' : false}
      animate="center"
      className="w-full space-y-5"
    >

      {activeCategory === null ? (
        <>
          <PageHeader title="Settings" />
          <nav aria-label="Settings categories" className="grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-3">
            {categoryIndex.map(({ id, icon: Icon, summary }) => (
              <button
                key={id}
                type="button"
                onClick={() => openCategory(id)}
                className="press-feedback panel group flex w-full items-center gap-4 p-4 text-left hover:bg-dark-raised md:p-5"
              >
                <Icon size={22} className="shrink-0 text-accent-red" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{categoryDetails[id].title}</span>
                  <span className="mt-0.5 block truncate text-sm text-ui-gray">{summary}</span>
                </span>
                <ChevronRightIcon size={20} className="text-ui-gray transition-transform duration-200 group-hover:translate-x-1" />
              </button>
            ))}
          </nav>
        </>
      ) : (
        <div className="space-y-2">
          <button type="button" onClick={closeCategory} className="btn btn-quiet -ml-3">
            <ArrowLeftIcon size={18} />
            Back to Settings
          </button>
          <PageHeader
            title={categoryDetails[activeCategory].title}
            subtitle={categoryDetails[activeCategory].description}
          />
        </div>
      )}

      {/* Development settings */}
      {activeCategory === 'development' ? <div className="space-y-3">
        <CollapsibleSection
          title="Black & White"
          hint="Developer · Stop Bath · Fixer · Wash"
          defaultOpen={false}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <DurationSettingField
              label="Developer"
              value={settings.defaultBwDeveloper}
              onChange={(value) => handleChange('defaultBwDeveloper', value)}
            />
            <DurationSettingField
              label="Stop Bath"
              value={settings.defaultStopBath}
              onChange={(value) => handleChange('defaultStopBath', value)}
            />
            <DurationSettingField
              label="Fixer"
              value={settings.defaultFixer}
              onChange={(value) => handleChange('defaultFixer', value)}
            />
            <DurationSettingField
              label="Wash"
              value={settings.defaultWash}
              onChange={(value) => handleChange('defaultWash', value)}
            />
          </div>
          <div className="space-y-1.5 md:max-w-[calc(50%-0.5rem)]">
            <span className="field-label block">Temperature (°C)</span>
            <TemperatureInput value={settings.defaultBwTempC} onChange={(value) => handleChange('defaultBwTempC', value)} />
          </div>
        </CollapsibleSection>

        <CollapsibleSection
          title="Color Negative & Slide"
          hint="Developer · Blix · Wash"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <DurationSettingField
              label="Developer"
              value={settings.defaultColorDeveloper}
              onChange={(value) => handleChange('defaultColorDeveloper', value)}
            />
            <DurationSettingField
              label="Blix"
              value={settings.defaultColorBlix}
              onChange={(value) => handleChange('defaultColorBlix', value)}
            />
            <DurationSettingField
              label="Wash"
              value={settings.defaultColorWash}
              onChange={(value) => handleChange('defaultColorWash', value)}
            />
          </div>
          <p className="text-sm text-ui-gray">Stop bath is not included for color process.</p>
          <div className="space-y-1.5 md:max-w-[calc(50%-0.5rem)]">
            <span className="field-label block">Temperature (°C)</span>
            <TemperatureInput value={settings.defaultColorTempC} onChange={(value) => handleChange('defaultColorTempC', value)} />
          </div>
        </CollapsibleSection>

        <div className="panel p-4 md:p-5">
          <PreferenceToggle
            checked={settings.autoTrackChemRolls}
            label="Auto-track rolls"
            description="Automatically increment the roll count of a matching developer batch in Chems when a session completes. The developer name must exactly match the chemistry name."
            onToggle={() => handleChange('autoTrackChemRolls', !settings.autoTrackChemRolls)}
          />
        </div>

        <div className="panel space-y-3 p-4 md:p-5">
          <div>
            <h2 className="font-semibold">Phase countdown</h2>
            <p className="mt-1 text-sm text-ui-gray">Delay before each phase starts, with audible beeps.</p>
          </div>
          <Segmented
            label="Phase countdown"
            value={settings.phaseCountdown}
            onChange={(value) => handleChange('phaseCountdown', value)}
            options={([0, 5, 10] as PhaseCountdown[]).map((value) => ({
              value,
              label: value === 0 ? 'No delay' : `${value} sec`,
            }))}
          />
        </div>

        <div className="panel p-4 md:p-5">
          <PreferenceToggle
            checked={settings.yoloRun}
            label="Yolo run"
            description="Automatically move into the next phase without needing a manual Start press. If a phase countdown is set, it still runs before each auto-started phase."
            onToggle={() => handleChange('yoloRun', !settings.yoloRun)}
          />
        </div>

        <div className="px-1 pt-2 text-sm leading-relaxed text-ui-gray">
          <h2 className="font-semibold text-white">Offline chart data</h2>
          <p className="mt-1 max-w-prose">
            The built-in development chart used for offline recipe lookups contains manufacturer starting-point times for box speed at 20&nbsp;°C, compiled from manufacturer datasheets. Times requested at other temperatures or pushed/pulled ratings are scaled with generic compensation factors and flagged as rough estimates. Always verify against the current manufacturer datasheet for your batch.
          </p>
        </div>
      </div> : null}

      {/* Display */}
      {activeCategory === 'display' ? <div className="space-y-4">
        <OptionCards<AppTheme>
          label="Theme"
          value={settings.theme}
          onChange={(value) => handleChange('theme', value)}
          options={[
            {
              value: 'dark',
              title: 'Standard',
              description: 'White text on black. Bright and readable in normal light.',
            },
            {
              value: 'safelight',
              title: 'Safelight',
              description: 'Deep red on pure black. Preserves night vision and protects paper in the darkroom.',
            },
          ]}
        />
        <p className="px-1 text-sm text-ui-gray">
          You can also flip themes anytime with the lamp icon in the header or the timer controls.
        </p>
      </div> : null}

      {/* AI settings */}
      {activeCategory === 'ai' ? <div className="space-y-3">
        <div className="panel space-y-3 p-4 md:p-5">
          <div>
            <h2 className="font-semibold">Default provider</h2>
            <p className="mt-1 text-sm text-ui-gray">You can still switch it while searching.</p>
          </div>
          <Segmented<AIProvider>
            label="Default provider"
            value={settings.aiProvider}
            onChange={(value) => handleChange('aiProvider', value)}
            options={[{ value: 'gemini', label: 'Gemini' }, { value: 'mistral', label: 'Mistral' }]}
          />
        </div>

        <div className="panel space-y-4 p-4 md:p-5">
          <h2 className="font-semibold">API key storage</h2>
          <OptionCards<ApiKeyPersistenceMode>
            label="API key storage"
            value={settings.apiKeyPersistenceMode}
            onChange={(value) => handleChange('apiKeyPersistenceMode', value)}
            options={[
              {
                value: 'session',
                title: 'Session-only',
                description: 'Keys clear after a full reload or reopen.',
              },
              {
                value: 'encrypted',
                title: 'Secure remember',
                description: 'Save encrypted keys on this device and unlock them with a passphrase.',
              },
            ]}
          />

          {settings.apiKeyPersistenceMode === 'encrypted' && (
            <div className="space-y-4 border-t border-dark-border pt-4">

              {hasEncryptedApiKeys && isVaultLocked && (
                <div className="space-y-3 border border-dark-border p-4 rounded-xl">
                  <div className="space-y-1">
                    <p className="font-semibold">Unlock saved keys</p>
                    <p className="text-sm text-ui-gray leading-relaxed">
                      Unlock your remembered keys to use or edit them in this session.
                    </p>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="password"
                      value={unlockPassphrase}
                      onChange={(event) => setUnlockPassphrase(event.target.value)}
                      className="input-field mobile-form-control-inline w-full"
                      placeholder="Enter passphrase"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      onClick={handleUnlock}
                      disabled={isUnlocking}
                      className="btn px-4 sm:min-w-[9rem] disabled:opacity-60"
                    >
                      {isUnlocking ? 'Unlocking…' : 'Unlock'}
                    </button>
                  </div>
                  {unlockError ? <p className="text-sm text-accent-red">{unlockError}</p> : null}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="field-label block">Passphrase</label>
                  <input
                    type="password"
                    value={securePassphrase}
                    onChange={(event) => setSecurePassphrase(event.target.value)}
                    className="input-field mobile-form-control-inline w-full"
                    placeholder={hasEncryptedApiKeys ? 'Only needed to update saved keys' : 'Create a passphrase'}
                    autoComplete="new-password"
                    spellCheck={false}
                  />
                </div>
                <div className="space-y-1">
                  <label className="field-label block">Confirm Passphrase</label>
                  <input
                    type="password"
                    value={securePassphraseConfirm}
                    onChange={(event) => setSecurePassphraseConfirm(event.target.value)}
                    className="input-field mobile-form-control-inline w-full"
                    placeholder="Confirm passphrase"
                    autoComplete="new-password"
                    spellCheck={false}
                  />
                </div>
              </div>
              <p className="text-sm text-ui-gray leading-relaxed">
                Needed when you first save remembered keys, or when you update them later.
              </p>

              {hasEncryptedApiKeys && (
                <button
                  type="button"
                  onClick={handleForgetSavedKeys}
                  disabled={isForgettingKeys}
                  className="btn min-h-12 w-full sm:w-auto"
                >
                  {isForgettingKeys ? 'Forgetting Saved Keys…' : 'Forget Saved Keys'}
                </button>
              )}
            </div>
          )}
        </div>

        <CollapsibleSection
          title="Gemini API Key"
          hint={
            settings.apiKeyPersistenceMode === 'encrypted' && hasEncryptedApiKeys && isVaultLocked
              ? 'Unlock required'
              : geminiApiKey
                ? 'Key configured'
                : 'Not configured'
          }
        >
          <p className="text-sm text-ui-gray leading-relaxed">
            Use Gemini Helium (with Gemini 3.5 Flash-Lite and Google Search as fallback) to look up film recipes, checked against the built-in chart.
          </p>
          <div className="space-y-1">
            <label className="field-label block">Gemini Key</label>
            <div className="flex gap-2">
              <input
                type={showGeminiKey ? 'text' : 'password'}
                value={geminiApiKey}
                onChange={(e) => setGeminiApiKey(e.target.value)}
                className="input-field mobile-form-control-inline w-full"
                placeholder={
                  settings.apiKeyPersistenceMode === 'encrypted' && hasEncryptedApiKeys && isVaultLocked
                    ? 'Unlock saved keys to view or edit'
                    : 'AIza...'
                }
                autoComplete="off"
                spellCheck={false}
                disabled={settings.apiKeyPersistenceMode === 'encrypted' && hasEncryptedApiKeys && isVaultLocked}
              />
              <button
                type="button"
                onClick={() => setShowGeminiKey((v) => !v)}
                disabled={settings.apiKeyPersistenceMode === 'encrypted' && hasEncryptedApiKeys && isVaultLocked}
                className="btn px-4 flex items-center justify-center min-w-[44px]"
                aria-label={showGeminiKey ? 'Hide Gemini key' : 'Show Gemini key'}
              >
                {showGeminiKey ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
              </button>
            </div>
          </div>
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-accent-red hover:underline text-sm"
          >
            Open Google AI Studio <ExternalLinkIcon size={10} />
          </a>
        </CollapsibleSection>

        <CollapsibleSection
          title="Mistral API Key"
          hint={
            settings.apiKeyPersistenceMode === 'encrypted' && hasEncryptedApiKeys && isVaultLocked
              ? 'Unlock required'
              : mistralApiKey
                ? 'Key configured'
                : 'Not configured'
          }
        >
          <p className="text-sm text-ui-gray leading-relaxed">
            Use Mistral Large with web search (Mistral Medium, then Mistral 5 Flash and Nano as fallbacks) to look up film recipes, checked against the built-in chart.
          </p>
          <div className="space-y-1">
            <label className="field-label block">Mistral Key</label>
            <div className="flex gap-2">
              <input
                type={showMistralKey ? 'text' : 'password'}
                value={mistralApiKey}
                onChange={(e) => setMistralApiKey(e.target.value)}
                className="input-field mobile-form-control-inline w-full"
                placeholder={
                  settings.apiKeyPersistenceMode === 'encrypted' && hasEncryptedApiKeys && isVaultLocked
                    ? 'Unlock saved keys to view or edit'
                    : '...'
                }
                autoComplete="off"
                spellCheck={false}
                disabled={settings.apiKeyPersistenceMode === 'encrypted' && hasEncryptedApiKeys && isVaultLocked}
              />
              <button
                type="button"
                onClick={() => setShowMistralKey((v) => !v)}
                disabled={settings.apiKeyPersistenceMode === 'encrypted' && hasEncryptedApiKeys && isVaultLocked}
                className="btn px-4 flex items-center justify-center min-w-[44px]"
                aria-label={showMistralKey ? 'Hide Mistral key' : 'Show Mistral key'}
              >
                {showMistralKey ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
              </button>
            </div>
          </div>
          <a
            href="https://console.mistral.ai/api-keys/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-accent-red hover:underline text-sm"
          >
            Open Mistral API Keys <ExternalLinkIcon size={10} />
          </a>
        </CollapsibleSection>

        <div className="flex items-start gap-3 px-1 py-2">
          <ShieldIcon size={18} className="text-ui-gray mt-0.5 shrink-0" />
          <p className="text-sm text-ui-gray leading-relaxed">
            Requests still go directly from your browser to Google or Mistral. Session-only keys are not stored. Remembered keys are stored encrypted.
          </p>
        </div>

        <div>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving || isSavingSettings}
            className="btn btn-primary min-h-14 w-full text-base"
          >
            <SaveIcon size={18} />
            <span>{isSaving ? 'Saving API Keys…' : isSavingSettings ? 'Saving Settings…' : 'Save API Keys'}</span>
          </button>
        </div>
      </div> : null}

      {/* Notifications */}
      {activeCategory === 'notifications' ? <div className="space-y-3">
          <>
            {!notificationsSupported() ? (
              <div className="panel space-y-1 p-4 md:p-5">
                <p className="font-semibold">Notifications</p>
                <p className="text-sm leading-relaxed text-ui-gray">
                  Not available in this browser. On iPhone and iPad, add DarkTimer to your Home Screen first.
                </p>
              </div>
            ) : (
            <div className="panel space-y-3 p-4 md:p-5">
            <div className="flex items-center justify-between gap-4">
              <label className="cursor-pointer font-semibold" htmlFor="notif-toggle">Enable notifications</label>
              <Switch
                id="notif-toggle"
                label="Enable notifications"
                checked={settings.notificationsEnabled && permissionStatus === 'granted'}
                disabled={permissionStatus !== 'granted'}
                onToggle={() => handleChange('notificationsEnabled', !settings.notificationsEnabled)}
              />
            </div>

            {permissionStatus !== 'granted' && (
              <div className="space-y-3">
                <p className="text-sm text-ui-gray leading-relaxed">
                  {permissionStatus === 'denied'
                    ? 'Notification permission was denied. Enable it in your browser site settings.'
                    : 'See when each bath ends and when to agitate, even after switching apps.'}
                </p>
                {permissionStatus !== 'denied' && (
                  <button
                    type="button"
                    onClick={handleRequestPermission}
                    className="btn flex items-center gap-2 px-4 py-2 text-sm"
                  >
                    <BellIcon size={14} />
                    Grant Permission
                  </button>
                )}
              </div>
            )}

            {permissionStatus === 'granted' && (
              <p className="text-sm text-ui-gray">
                Permission granted. See when each bath ends and when to agitate, even after switching apps.
              </p>
            )}

            </div>
            )}

              <div className="panel space-y-3 p-4 md:p-5">
                <div className="space-y-1">
                  <p className="font-semibold">Cue volume</p>
                  <p className="text-sm text-ui-gray leading-relaxed">
                    Loudness of the agitation and phase-end beeps. Turn it up for rooms with running water or fans.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(settings.cueVolume * 100)}
                    onChange={(event) => handleChange('cueVolume', Number(event.target.value) / 100)}
                    className="slider"
                    aria-label="Cue volume"
                  />
                  <span className="w-12 shrink-0 text-right text-sm tabular-nums text-ui-gray">
                    {Math.round(settings.cueVolume * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={playTestBeep}
                    className="btn flex h-11 w-11 min-w-0 shrink-0 items-center justify-center px-0 py-0"
                    aria-label="Play test beep"
                  >
                    <VolumeIcon size={15} />
                  </button>
                </div>
              </div>

              <div className="panel space-y-3 p-4 md:p-5">
                <div>
                  <p className="font-semibold">Agitation light</p>
                  <p className="mt-1 text-sm leading-relaxed text-ui-gray">
                    The screen turns red for ten seconds each time agitation is due. Border lights only the edge and the dial, which is easier on photosensitive eyes. Dial only is the calmest.
                  </p>
                </div>
                <Segmented<AgitationFlashMode>
                  label="Agitation light"
                  value={settings.agitationFlashMode}
                  onChange={(value) => handleChange('agitationFlashMode', value)}
                  options={[
                    { value: 'full', label: 'Full screen' },
                    { value: 'border', label: 'Border' },
                    { value: 'off', label: 'Dial only' },
                  ]}
                />
              </div>

              <div className="panel p-4 md:p-5">
              <PreferenceToggle
                checked={settings.agitationVibrationEnabled}
                disabled={!vibrationSupported}
                label="Vibration cues"
                description={
                  vibrationSupported
                    ? 'Short double pulse for agitation, one long pulse for phase end. Tell them apart by feel alone.'
                    : 'Vibration is not supported on this device or browser.'
                }
                onToggle={() => handleChange('agitationVibrationEnabled', !settings.agitationVibrationEnabled)}
              />
              </div>

              <div className="panel p-4 md:p-5">
                <PreferenceToggle
                  checked={settings.lockScreenControls}
                  disabled={!lockScreenSupported()}
                  label="Lock screen controls"
                  description={
                    lockScreenSupported()
                      ? 'Shows the current bath with Pause where music controls normally appear. Stops any music that is playing.'
                      : 'Lock screen controls are not supported on this device or browser.'
                  }
                  onToggle={() => handleChange('lockScreenControls', !settings.lockScreenControls)}
                />
              </div>
          </>
      </div> : null}

      {activeCategory === 'data' ? <div className="space-y-3">
        <BackupSection />

        <div className="panel space-y-4 p-4 md:p-5">
          <div className="space-y-1">
            <p className="font-semibold">Saved sessions</p>
            <p className="text-sm text-ui-gray leading-relaxed">
              {sessionCount === 0
                ? 'No session history is saved right now.'
                : `${sessionCount} session${sessionCount === 1 ? '' : 's'} saved locally in DarkTimer history.`}
            </p>
          </div>

          {confirmClearHistory ? (
            <div className="space-y-3 rounded-xl bg-dark-bg p-4">
              <p className="text-sm text-accent-red">
                Clear all saved session history?
              </p>
              <p className="text-sm leading-relaxed text-ui-gray">
                This only removes the history log. Your presets, settings, and API key storage stay untouched.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => void handleClearHistory()}
                  disabled={isClearingHistory}
                  className="btn btn-primary min-h-12"
                >
                  {isClearingHistory ? 'Clearing History…' : 'Yes, Clear History'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearHistory(false)}
                  disabled={isClearingHistory}
                  className="btn min-h-12"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setHistoryError('');
                setConfirmClearHistory(true);
              }}
              disabled={sessionCount === 0}
              className="btn min-h-12 w-full sm:w-auto"
            >
              Clear History
            </button>
          )}

          {historyError ? <p className="text-sm text-accent-red">{historyError}</p> : null}
        </div>

        <div className="panel space-y-4 p-4 md:p-5">
          <div className="space-y-1">
            <p className="font-semibold">Reset app data</p>
            <p className="text-sm text-ui-gray leading-relaxed">
              Permanently delete all data stored on this device: presets, session history, chemistry batches, settings, and API keys. The app will reload.
            </p>
          </div>

          {confirmClearAll ? (
            <div className="space-y-3 rounded-xl bg-dark-bg p-4">
              <p className="text-sm text-accent-red">
                Delete everything? This cannot be undone.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={() => void handleClearAllData()}
                  disabled={isClearingAll}
                  className="btn btn-primary min-h-12"
                >
                  {isClearingAll ? 'Clearing…' : 'Yes, Reset Everything'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  disabled={isClearingAll}
                  className="btn min-h-12"
                >
                  Cancel
                </button>
              </div>
              {clearAllError ? <p className="text-sm text-accent-red">{clearAllError}</p> : null}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setClearAllError('');
                setConfirmClearAll(true);
              }}
              className="btn btn-danger min-h-12 w-full sm:w-auto"
            >
              Reset App Data
            </button>
          )}
        </div>
      </div> : null}

      {activeCategory !== null && settingsError ? <p className="text-sm text-accent-red">{settingsError}</p> : null}
      {activeCategory === 'ai' && saveError ? <p className="text-sm text-accent-red">{saveError}</p> : null}

    </motion.div>
  );
};
