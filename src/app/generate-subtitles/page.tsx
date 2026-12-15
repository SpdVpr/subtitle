import { GenerationPage, generationMetadata } from '@/components/generation/generation-page'

export const metadata = generationMetadata('en')
export default function Page() { return <GenerationPage locale="en"/> }
