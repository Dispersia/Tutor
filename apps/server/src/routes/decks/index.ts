import type { App } from '../../context'
import { registerDeckAudit } from './audit'
import { registerDeckCards } from './cards'
import { registerDeckCreate } from './create'
import { registerDeckGrow } from './grow'
import { registerDeckHistory } from './history'
import { registerDeckList } from './list'
import { registerDeckPitch } from './pitch'
import { registerDeckSettings } from './settings'

export function registerDecks(app: App) {
  registerDeckList(app)
  registerDeckCreate(app)
  registerDeckCards(app)
  registerDeckGrow(app)
  registerDeckHistory(app)
  registerDeckSettings(app)
  registerDeckPitch(app)
  registerDeckAudit(app)
}
