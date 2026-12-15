#ifndef FF3_EPISODE_ITEM_H
#define FF3_EPISODE_ITEM_H
/* Keep the physical ID through inventory, rollback and display. Only
 * dispatch and the menu's HP-window policy use the preset ID. */
#ifdef FF3_EPISODE_SLOT
#define FF3_ITEM_EFFECT(id) ((id)==FF3_EPISODE_SLOT?FF3_EPISODE_PRESET:(id))
#else
#define FF3_ITEM_EFFECT(id) (id)
#endif
#endif
