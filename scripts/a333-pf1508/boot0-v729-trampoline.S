/*
 * ARMv7/ARMv8-AArch32 FEL trampoline to run stock PF1508 boot0_sdcard.fex
 * V0.72900 init_DRAM(0, 0x63800) and return cleanly to BROM FEL.
 *
 * Linked/loaded at 0x69000 (FEL scratchpad).
 * Features:
 *   - Immediately saves CPSR and masks IRQ+FIQ (`cpsid if`) before touching
 *     0x45800..0x46000 (BROM's sp_irq stack at 0x45c00).
 *   - Enables CP10/CP11 (VFP/NEON) in CPACR with explicit ISB
 *     (stock boot0's dst_neon_init0 at 0x4595c lacks ISB before vmsr fpexc).
 *   - Mode flag at 0x63b3c:
 *       0 (dry)   : copy + i2c_init + boot0 printf self-test + restore
 *       1 (dram)  : copy + i2c_init + V0.72900 init_DRAM(0, 0x63800) + restore
 */
.syntax unified
.arm
.text
.global _start
_start:
    /* Exact 28-byte xfel A333 cache-sync prefix */
    mov r0, #0
    mcr p15, 0, r0, c8, c7, 0
    mcr p15, 0, r0, c7, c5, 0
    mcr p15, 0, r0, c7, c5, 6
    mcr p15, 0, r0, c7, c10, 4
    mcr p15, 0, r0, c7, c5, 4
    b synced

synced:
    /* Save CPSR and mask IRQ+FIQ immediately */
    mrs r1, CPSR
    cpsid if

    /* Save BROM r4-r11, sp, lr, cpsr to 0x63b00 */
    ldr r12, =0x00063b00
    stmia r12, {r4-r11}
    str sp, [r12, #32]
    str lr, [r12, #36]
    str r1, [r12, #40]

    /* Write result header: magic, stage=1, init_cpsr, init_sp */
    ldr r4, =0x00063b40
    ldr r0, =0x50465637        /* "PFV7" */
    str r0, [r4, #0]
    mov r0, #1
    str r0, [r4, #4]
    str r1, [r4, #20]          /* init_cpsr */
    str sp, [r4, #24]          /* init_sp */

    /* Zero log_len at 0x63ffc and first word of log at 0x64000 */
    ldr r0, =0x00063ffc
    mov r1, #0
    str r1, [r0, #0]
    str r1, [r0, #4]

    /* Enable CP10/CP11 (VFP/NEON) cleanly with ISB */
    mrc p15, 0, r0, c1, c0, 2
    orr r0, r0, #0x00f00000
    mcr p15, 0, r0, c1, c0, 2
    mov r0, #0
    mcr p15, 0, r0, c7, c5, 4  /* ISB */

    /* Backup BROM 0x45800..0x46000 (2048 B) -> 0x65000 */
    ldr r0, =0x00045800
    ldr r1, =0x00065000
    mov r2, #512               /* 512 words = 2048 B */
1:
    ldr r3, [r0], #4
    str r3, [r1], #4
    subs r2, r2, #1
    bne 1b

    /* Copy staged boot0 (0x174c8 B = 23858 words) from 0x4c000 -> 0x44000 */
    ldr r0, =0x0004c000
    ldr r1, =0x00044000
    ldr r2, =23858
2:
    ldr r3, [r0], #4
    str r3, [r1], #4
    subs r2, r2, #1
    bne 2b

    /* Now 0x5c500..0x637ff is free; switch to clean stack at 0x63700 */
    ldr sp, =0x00063700

    /* Zero boot0 BSS 0x5b4c8..0x5c41c */
    ldr r0, =0x0005b4c8
    ldr r1, =0x0005c41c
    mov r2, #0
3:
    cmp r0, r1
    strlo r2, [r0], #4
    blo 3b

    /* Set PMU globals: *(0x5c400) = 3 (AXP2202), *(0x5c404) = 0x34 */
    ldr r0, =0x0005c400
    mov r1, #3
    str r1, [r0, #0]
    mov r1, #0x34
    str r1, [r0, #4]

    /* Sync caches/barriers before jumping into boot0 Thumb code */
    mov r0, #0
    mcr p15, 0, r0, c7, c5, 0
    mcr p15, 0, r0, c7, c5, 6
    mcr p15, 0, r0, c7, c10, 4
    mcr p15, 0, r0, c7, c5, 4

    /* Stage 2: call boot0 i2c_init(400000, 0x34) at 0x48bb4 | 1 */
    mov r0, #2
    str r0, [r4, #4]
    ldr r0, =400000
    mov r1, #0x34
    ldr r3, =0x00048bb5
    blx r3
    str r0, [r4, #8]           /* i2c_ret */

    /* Check mode flag at 0x63b3c (0 = dry printf self-test, 1 = run init_DRAM) */
    ldr r0, [r4, #-4]
    cmp r0, #0
    bne do_dram

    /* Dry-run printf self-test: print "V0.72900" (string at 0x58573) via boot0 printf 0x4739d */
    ldr r0, =0x00058573
    ldr r3, =0x0004739d
    blx r3
    b skip_dram

do_dram:
    /* Stage 3: call boot0 V0.72900 init_DRAM(0, 0x63800) at 0x47608 | 1 */
    mov r0, #3
    str r0, [r4, #4]
    mov r0, #0
    ldr r1, =0x00063800
    ldr r3, =0x00047609
    blx r3
    str r0, [r4, #12]          /* dram_size_mb */

skip_dram:
    /* Stage 4: record DRAMC_GAR (0x03008c0c) */
    mov r0, #4
    str r0, [r4, #4]
    ldr r1, =0x03008c0c
    ldr r0, [r1]
    str r0, [r4, #16]

    /* Restore BROM 0x45800..0x46000 from 0x65000 */
    ldr r0, =0x00065000
    ldr r1, =0x00045800
    mov r2, #512
4:
    ldr r3, [r0], #4
    str r3, [r1], #4
    subs r2, r2, #1
    bne 4b

    /* Sync caches/barriers before re-enabling IRQs / returning to BROM FEL */
    mov r0, #0
    mcr p15, 0, r0, c7, c5, 0
    mcr p15, 0, r0, c7, c5, 6
    mcr p15, 0, r0, c7, c10, 4
    mcr p15, 0, r0, c7, c5, 4

    /* Stage 5: done */
    mov r0, #5
    str r0, [r4, #4]

    /* Restore BROM r4-r11, sp, lr, CPSR and return */
    ldr r12, =0x00063b00
    ldmia r12, {r4-r11}
    ldr sp, [r12, #32]
    ldr lr, [r12, #36]
    ldr r1, [r12, #40]
    msr CPSR_c, r1
    bx lr

.ltorg
