/* A333 FEL scratchpad jump stub to U-Boot at 0x4A000000.
 * Disables IRQ/FIQ, invalidates TLB/I-cache/BTAC, barriers, and jumps to U-Boot.
 */
.syntax unified
.arm
.text
.global _start
_start:
    cpsid if
    mov r0, #0
    mcr p15, 0, r0, c8, c7, 0
    mcr p15, 0, r0, c7, c5, 0
    mcr p15, 0, r0, c7, c5, 6
    mcr p15, 0, r0, c7, c10, 4
    mcr p15, 0, r0, c7, c5, 4
    b synced
synced:
    ldr r0, entry
    bx r0
entry:
    .word 0x4a000000
