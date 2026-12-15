import Link from 'next/link'

export const metadata = {
  title: 'Page Not Found',
  robots: { index: false, follow: false },
}

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-background">
      <div className="max-w-md w-full text-center">
        <div className="mb-8">
          <h1 className="text-6xl font-bold text-gray-900 dark:text-foreground mb-4">404</h1>
          <h2 className="text-2xl font-semibold text-gray-700 dark:text-foreground mb-2">Page Not Found</h2>
          <p className="text-gray-600 dark:text-muted-foreground">
            The page you're looking for doesn't exist or has been moved.
          </p>
        </div>

        <div className="space-y-4">
          <Link
            href="/subtitles-search"
            className="inline-block bg-primary text-primary-foreground px-6 py-3 rounded-lg hover:bg-primary/90 transition-colors"
          >
            Search subtitles
          </Link>

          <div className="text-sm text-muted-foreground">
            <Link href="/translate" className="text-primary hover:underline">
              Translate a file
            </Link>
            {' • '}
            <Link href="/" className="text-primary hover:underline">
              Home
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
