import { useI18n } from '../i18n'
import GuideVi from './legal/GuideVi'
import GuideEn from './legal/GuideEn'

export default function Guide() {
  const { lang } = useI18n()
  return lang === 'en' ? <GuideEn /> : <GuideVi />
}
