/* Immutable tail of the event dictionary. text-window.c copies one
 * 32-byte chunk at a time with the existing bank-safe field reader.
 * Keep this bank independent of the town script interpreter. */
#pragma bank 32
#include <stdint.h>
#define FF3_RETURN_BYTES
#include "event-return-text.h"
