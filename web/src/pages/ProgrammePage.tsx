import { Link } from 'react-router-dom'
import { api } from '../api'
import { Button, ButtonLink } from '../components/Button'
import { Notice } from '../components/Notice'
import { Page } from '../components/Page'
import { SkillState } from '../components/SkillState'
import { Skeleton } from '../components/Skeleton'
import { errorMessage, useLoad } from '../lib/hooks'
import { useStart } from '../lib/start'
import './pages.css'

export function ProgrammePage() {
  const { data, error, loading, reload } = useLoad(api.state, 'state')
  const { start, busy, problem } = useStart()
  // Semester chapters first, earlier-year foundations last.
  const chapters = [...(data?.chapters ?? [])].sort((a, b) => Number(a.id === 'BASES') - Number(b.id === 'BASES'))

  return (
    <Page title="Programme">
      {loading && <Skeleton lines={8} />}
      {error !== undefined && <Notice tone="error" onRetry={reload}>{errorMessage(error)}</Notice>}
      {problem && <Notice tone="error">{problem}</Notice>}
      {data && data.skills.length === 0 && <Notice>Le programme est vide : les leçons ne sont pas encore installées.</Notice>}
      {chapters.map((chapter) => {
        const skills = data?.skills.filter((s) => s.chapter === chapter.id) ?? []
        if (!skills.length) return null
        return (
          <section key={chapter.id} className="stack-s">
            <h2>{chapter.title}</h2>
            <ul className="rows">
              {skills.map((skill) => (
                <li key={skill.id}>
                  <div className="row-text">
                    <Link to={`/lecon/${skill.id}`} className="skill-link">{skill.title}</Link>
                    <SkillState state={skill.state} />
                  </div>
                  {skill.state === 'new' ? (
                    <ButtonLink to={`/lecon/${skill.id}`} aria-label={`Voir la leçon : ${skill.title}`}>Voir la leçon</ButtonLink>
                  ) : (
                    <Button
                      busy={busy === `${skill.state === 'review-due' ? 'review' : 'practice'}:${skill.id}`}
                      aria-label={`${skill.state === 'review-due' ? 'Réviser' : 'S’exercer'} : ${skill.title}`}
                      onClick={() => void start(skill.state === 'review-due' ? 'review' : 'practice', skill.id)}>
                      {skill.state === 'review-due' ? 'Réviser' : 'S’exercer'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </Page>
  )
}
