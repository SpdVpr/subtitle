import { fixedMetadata } from '@/i18n/international-metadata'
import Page from '@/app/translate/page'

export const revalidate = 21600
export const generateMetadata = fixedMetadata(["translate"])

export default Page
