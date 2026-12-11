/* Read-only Thumb-2 helper placed at 0x4A003854 (dead code inside sunxi_set_bootcmd)
 * Called from getvar:partition-type:<name> at 0x4A05319E replacing strcpy(response+4, info.type).
 * Inputs: r0 = response + 4, r1 = &info.type (&info + 44).
 * Reads last sector of partition (100% read-only) and formats:
 *   "<start_hex>:<size_hex>:<last_byte_hex>:<nonzero_in_last_sec_hex>:<read_ret_hex>"
 */
.syntax unified
.thumb
.text
.global _start
.thumb_func
_start:
    push {r4, r5, r6, r7, r8, lr}
    mov r8, r0                  @ r8 = response + 4
    subs r1, r1, #44            @ r1 = &info
    ldr r4, [r1, #0]            @ r4 = info.start
    ldr r5, [r1, #4]            @ r5 = info.size
    sub sp, sp, #528            @ 512B sector buffer @ sp+16, + 16B stack args @ sp+0..15

    @ sunxi_flash_read(start + size - 1, 1, sp + 16)
    adds r0, r4, r5
    subs r0, r0, #1
    movs r1, #1
    add r2, sp, #16
    bl sunxi_flash_read         @ resolved by linker at 0x4a04c6ec
    mov r6, r0                  @ r6 = read_ret

    @ Inspect last sector at sp+16..sp+527
    add r2, sp, #16
    ldrb r7, [r2, #511]         @ r7 = byte 511
    movs r3, #0                 @ nonzero counter
    movs r1, #0
1:
    ldrb r0, [r2, r1]
    cbz r0, 2f
    adds r3, #1
2:
    adds r1, #1
    cmp r1, #512
    bne 1b

    @ sprintf(r8, fmt, start=r4, size=r5, byte511=r7, nonzero=r3, ret=r6)
    str r7, [sp, #0]
    str r3, [sp, #4]
    str r6, [sp, #8]
    mov r0, r8
    adr r1, fmt_str
    mov r2, r4
    mov r3, r5
    bl uboot_sprintf            @ resolved by linker at 0x4a066c7c

    add sp, sp, #528
    pop {r4, r5, r6, r7, r8, pc}

.align 2
fmt_str:
    .asciz "%x:%x:%02x:%x:%x"
