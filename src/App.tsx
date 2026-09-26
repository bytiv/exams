import { HashRouter, Link, Route, Routes } from 'react-router'
import Layout from './components/Layout.tsx'
import { UiProvider } from './components/overlays.tsx'
import { Empty } from './components/ui.tsx'
import { isLocal } from './lib/api.ts'
import { CatalogProvider } from './lib/data.tsx'
import Home from './pages/Home.tsx'
import QuizPage from './pages/QuizPage.tsx'
import SubjectPage from './pages/SubjectPage.tsx'
import TrashPage from './pages/TrashPage.tsx'

export default function App() {
  return (
    <HashRouter>
      <CatalogProvider>
        <UiProvider>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="s/:subject" element={<SubjectPage />} />
              <Route path="s/:subject/:exam" element={<QuizPage />} />
              {isLocal && <Route path="trash" element={<TrashPage />} />}
              <Route
                path="*"
                element={
                  <Empty icon="🧭" title="Page not found">
                    <Link to="/" className="text-accent-ink underline">
                      Back to subjects
                    </Link>
                  </Empty>
                }
              />
            </Route>
          </Routes>
        </UiProvider>
      </CatalogProvider>
    </HashRouter>
  )
}
