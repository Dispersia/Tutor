import type { App } from '../../context'
import { registerSkillCatalog } from './catalog'
import { registerSkillGear } from './gear'
import { registerSkillRigs } from './rigs'
import { registerSkillSets } from './sets'

export function registerSkills(app: App) {
  registerSkillRigs(app)
  registerSkillGear(app)
  registerSkillSets(app)
  registerSkillCatalog(app)
}
