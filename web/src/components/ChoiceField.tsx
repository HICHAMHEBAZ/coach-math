import { MathText } from './MathText'
import './fields.css'

export function ChoiceField({
  name, legend, options, value, onChange,
}: { name: string; legend: string; options: string[]; value: number | undefined; onChange: (index: number) => void }) {
  return (
    <fieldset>
      <legend className={legend ? undefined : 'sr-only'}>{legend ? <MathText text={legend} /> : 'Choisis une réponse'}</legend>
      <div className="stack-s">
        {options.map((option, i) => (
          <label key={i} className="choice">
            <input type="radio" name={name} checked={value === i} onChange={() => onChange(i)} />
            <span><MathText text={option} /></span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
