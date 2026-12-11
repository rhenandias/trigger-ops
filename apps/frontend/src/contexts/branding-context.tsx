import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import defaultLoginLogoDark from '@/assets/trigger-ops-logo-dark.svg'
import defaultSquareLogo from '@/assets/trigger-ops-logo-square.svg'
import defaultLoginLogoLight from '@/assets/trigger-ops-logo.svg'
import { api, type BrandingConfig } from '@/lib/api'
import {
  applyColorThemeToDom,
  COLOR_THEME_STORAGE_KEY,
  DEFAULT_COLOR_THEME,
  isValidColorTheme,
  type ColorThemeId,
} from '@/lib/color-themes'

export { defaultLoginLogoLight, defaultLoginLogoDark, defaultSquareLogo }

function getInitialCachedColorTheme(): ColorThemeId {
  try {
    const cached = localStorage.getItem(COLOR_THEME_STORAGE_KEY)
    return isValidColorTheme(cached) ? cached : DEFAULT_COLOR_THEME
  } catch {
    return DEFAULT_COLOR_THEME
  }
}

const DEFAULT_BRANDING: BrandingConfig = {
  showLoginLogo: true,
  colorTheme: DEFAULT_COLOR_THEME,
  loginLogoDataUrl: null,
  menuExpandedLogoDataUrl: null,
  menuCollapsedLogoDataUrl: null,
  updatedAt: null,
}

interface BrandingContextValue {
  branding: BrandingConfig
  colorTheme: ColorThemeId
  loadingBranding: boolean
  refreshBranding: () => Promise<void>
  updateBranding: (payload: {
    showLoginLogo?: boolean
    colorTheme?: ColorThemeId | null
    loginLogoDataUrl?: string | null
    menuExpandedLogoDataUrl?: string | null
    menuCollapsedLogoDataUrl?: string | null
  }) => Promise<BrandingConfig>
}

const BrandingContext = createContext<BrandingContextValue>({
  branding: DEFAULT_BRANDING,
  colorTheme: DEFAULT_COLOR_THEME,
  loadingBranding: true,
  refreshBranding: async () => undefined,
  updateBranding: async () => DEFAULT_BRANDING,
})

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [branding, setBranding] = useState<BrandingConfig>(() => ({
    ...DEFAULT_BRANDING,
    colorTheme: getInitialCachedColorTheme(),
  }))
  const [loadingBranding, setLoadingBranding] = useState(true)

  const colorTheme: ColorThemeId = isValidColorTheme(branding.colorTheme)
    ? branding.colorTheme
    : DEFAULT_COLOR_THEME

  useEffect(() => {
    applyColorThemeToDom(colorTheme)
  }, [colorTheme])

  const refreshBranding = useCallback(async () => {
    try {
      const data = await api.getBranding()
      const resolvedTheme = isValidColorTheme(data.colorTheme)
        ? data.colorTheme
        : DEFAULT_COLOR_THEME
      applyColorThemeToDom(resolvedTheme)
      setBranding({ ...data, colorTheme: resolvedTheme })
    } catch {
      // Mantém valores padrão/cache em caso de indisponibilidade temporária
    } finally {
      setLoadingBranding(false)
    }
  }, [])

  useEffect(() => {
    void refreshBranding()
  }, [refreshBranding])

  const updateBranding = useCallback(
    async (payload: {
      showLoginLogo?: boolean
      colorTheme?: ColorThemeId | null
      loginLogoDataUrl?: string | null
      menuExpandedLogoDataUrl?: string | null
      menuCollapsedLogoDataUrl?: string | null
    }) => {
      if (payload.colorTheme !== undefined) {
        applyColorThemeToDom(payload.colorTheme || DEFAULT_COLOR_THEME)
      }
      const updated = await api.updateBranding(payload)
      const resolvedTheme = isValidColorTheme(updated.colorTheme)
        ? updated.colorTheme
        : DEFAULT_COLOR_THEME
      applyColorThemeToDom(resolvedTheme)
      const normalized = { ...updated, colorTheme: resolvedTheme }
      setBranding(normalized)
      return normalized
    },
    [],
  )

  const value = useMemo(
    () => ({
      branding,
      colorTheme,
      loadingBranding,
      refreshBranding,
      updateBranding,
    }),
    [branding, colorTheme, loadingBranding, refreshBranding, updateBranding],
  )

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>
}

export function useBranding() {
  return useContext(BrandingContext)
}
