import { Leaf } from 'lucide-react'

export function Brand({ light = false }: { light?: boolean }) {
  return <span className={`brand ${light ? 'brand-light' : ''}`}><span className="brand-mark"><Leaf size={19} strokeWidth={2.4} /></span><span>nutri<span className="brand-fit">fit</span><small> AI</small></span></span>
}
