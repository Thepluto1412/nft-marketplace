import { useI18n } from '../i18n'
import PrivacyVi from './legal/PrivacyVi'
import PrivacyEn from './legal/PrivacyEn'

export default function Privacy() {
  const { lang } = useI18n()
  return lang === 'en' ? <PrivacyEn /> : <PrivacyVi />
}
