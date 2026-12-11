/*
 * Thumb serial_putc hook loaded at 0x63a00 (called via 0x63a01).
 * Appends byte in r0 to SRAM ring buffer 0x64000 (len word at 0x63ffc, cap 4095).
 */
.syntax unified
.thumb
.text
.global _start
.thumb_func
_start:
    ldr r1, =0x00063ffc
    ldr r2, [r1, #0]
    ldr r3, =4095
    cmp r2, r3
    bhs 1f
    ldr r3, =0x00064000
    strb r0, [r3, r2]
    adds r2, #1
    str r2, [r1, #0]
    movs r0, #0
    strb r0, [r3, r2]
1:
    bx lr
.ltorg
