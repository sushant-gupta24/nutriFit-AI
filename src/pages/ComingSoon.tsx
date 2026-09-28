import { ArrowRight, Sparkles } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'

const descriptions: Record<string, { title: string; description: string }> = {
  'nutrition-test': { title: 'Nutrition test', description: 'A thoughtful assessment to help us understand your goals, preferences, and everyday routine.' },
  food: { title: 'Food', description: 'Explore balanced food choices and get ready for personalized food insights.' },
  kitchen: { title: 'My kitchen', description: 'Keep the ingredients you have on hand organized for smarter meal planning.' },
  exercise: { title: 'Exercise', description: 'Find movement and yoga ideas matched to your energy and fitness goals.' },
  history: { title: 'History', description: 'A clear view of your nutrition, hydration, and wellness habits over time.' },
  grocery: { title: 'Grocery', description: 'Turn meal ideas into a practical shopping list that works for you.' },
  assistant: { title: 'AI assistant', description: 'Your thoughtful wellness companion is being prepared for the next module.' },
  shops: { title: 'Nearby shops', description: 'Discover local places to find the ingredients and essentials you need.' },
}

export function ComingSoon() {
  const slug = useLocation().pathname.split('/').pop() ?? ''
  const { title, description } = descriptions[slug] ?? descriptions.food
  return <section className="coming-page"><div className="coming-orb"><Sparkles size={31} /></div><span className="eyebrow">COMING IN THE NEXT MODULE</span><h1>{title}</h1><p>{description}</p><div className="coming-note"><span className="note-dot" /> We’re building this around your personal profile and preferences.</div><Link className="text-link" to="/app/dashboard">Back to dashboard <ArrowRight size={16} /></Link></section>
}
