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

export { defaultLoginLogoLight, defaultLoginLogoDark, defaultSquareLogo }

const DEFAULT_BRANDING: BrandingConfig = {
  showLoginLogo: true,
  loginLogoDataUrl: null,
  menuExpandedLogoDataUrl: null,
  menuCollapsedLogoDataUrl: null,
  updatedAt: null,
}

interface BrandingContextValue {
  branding: BrandingConfig
  loadingBranding: boolean
  refreshBranding: () => Promise<void>
  updateBranding: (payload: {
    showLoginLogo?: boolean
    loginLogoDataUrl?: string | null
    menuExpandedLogoDataUrl?: string | null
    menuCollapsedLogoDataUrl?: string | null
  }) => Promise<BrandingConfig>
}

const BrandingContext = createContext<BrandingContextValue>({
  branding: DEFAULT_BRANDING,
  loadingBranding: true,
  refreshBranding: async () => undefined,
  updateBranding: async () => DEFAULT_BRANDING,
})

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING)
  const [loadingBranding, setLoadingBranding] = useState(true)

  const refreshBranding = useCallback(async () => {
    try {
      const data = await api.getBranding()
      setBranding(data)
    } catch {
      // Mantém valores padrão em caso de indisponibilidade temporária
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
      loginLogoDataUrl?: string | null
      menuExpandedLogoDataUrl?: string | null
      menuCollapsedLogoDataUrl?: string | null
    }) => {
      const updated = await api.updateBranding(payload)
      setBranding(updated)
      return updated
    },
    [],
  )

  const value = useMemo(
    () => ({
      branding,
      loadingBranding,
      refreshBranding,
      updateBranding,
    }),
    [branding, loadingBranding, refreshBranding, updateBranding],
  )

  return <BrandingContext.Provider value={value}>{children}</BrandingContext.Provider>
}

export function useBranding() {
  return useContext(BrandingContext)
}
