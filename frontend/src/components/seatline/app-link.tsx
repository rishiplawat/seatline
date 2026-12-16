import { Link, type LinkProps } from 'react-router-dom'
// Real anchors retain Enter, modifier-click and open-in-new-tab semantics on first render.
export function AppLink({
  href,
  ...props
}: Omit<LinkProps, 'to'> & { href: string }) {
  return <Link to={href} {...props} />
}
