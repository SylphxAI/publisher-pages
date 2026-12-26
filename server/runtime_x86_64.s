# Freestanding zero-C, zero-libc x86-64 Linux runtime for publisher-pages-sx.
# Zero writable globals: all mutable state lives in stack or anonymous mmap arena.
# Handles SXPK validation, signalfd4 SIGTERM/SIGINT graceful drain, epoll loop,
# partial recv/sendmsg(MSG_NOSIGNAL, iov[2]), HTTP/1.1 Keep-Alive & idle sweep.

.equ SYS_CLOSE,         3
.equ SYS_READ,          0
.equ SYS_WRITE,         1
.equ SYS_MMAP,          9
.equ SYS_RT_SIGACTION,  13
.equ SYS_RT_SIGPROCMASK,14
.equ SYS_SOCKET,        41
.equ SYS_RECVFROM,      45
.equ SYS_SENDMSG,       46
.equ SYS_BIND,          49
.equ SYS_LISTEN,        50
.equ SYS_SETSOCKOPT,    54
.equ SYS_CLOCK_GETTIME, 228
.equ SYS_EXIT_GROUP,    231
.equ SYS_EPOLL_WAIT,    232
.equ SYS_EPOLL_CTL,     233
.equ SYS_OPENAT,        257
.equ SYS_ACCEPT4,       288
.equ SYS_SIGNALFD4,     289
.equ SYS_EPOLL_CREATE1, 291
.equ SYS_STATX,         332

.equ AT_FDCWD,          -100
.equ AT_EMPTY_PATH,     0x1000
.equ O_RDONLY,          0
.equ O_NONBLOCK,        0x800
.equ O_CLOEXEC,         0x80000
.equ STATX_TYPE,        1
.equ STATX_SIZE,        0x200
.equ PROT_READ,         1
.equ PROT_WRITE,        2
.equ MAP_PRIVATE,       2
.equ MAP_ANONYMOUS,     0x20
.equ MAP_NORESERVE,     0x4000
.equ AF_INET,           2
.equ SOCK_STREAM,       1
.equ SOCK_CLOEXEC,      0x80000
.equ SOCK_NONBLOCK,     0x800
.equ IPPROTO_TCP,       6
.equ SOL_SOCKET,        1
.equ SO_REUSEADDR,      2
.equ MSG_NOSIGNAL,      0x4000
.equ EPOLL_CTL_ADD,     1
.equ EPOLL_CTL_DEL,     2
.equ EPOLL_CTL_MOD,     3
.equ EPOLLIN,           1
.equ EPOLLOUT,          4
.equ EPOLLERR,          8
.equ EPOLLHUP,          16
.equ EPOLLRDHUP,        0x2000
.equ MAX_CONNS,         512
.equ SLOT_SIZE,         12288
.equ S_SLOTS_BASE,      4096
.equ STATE_SIZE,        6295552
.equ IDLE_TIMEOUT_SEC,  10
.equ SXPK_MAGIC,        0x4b505853

.equ S_PACK_PTR,   0
.equ S_PACK_SIZE,  8
.equ S_ENTRY_CNT,  16
.equ S_DATA_START, 24
.equ S_NF_IDX,     32
.equ S_EPOLL_FD,   40
.equ S_LISTEN_FD,  44
.equ S_SIG_FD,     48
.equ S_DRAINING,   52
.equ S_ACTIVE,     56
.equ S_EVENTS,     64
.equ S_SIGINFO,    832
.equ S_NOW_SEC,    960

.equ C_FD,         0
.equ C_STATE,      4
.equ C_RX_LEN,     8
.equ C_HDR_LEN,    12
.equ C_HDR_SENT,   16
.equ C_KEEP_ALIVE, 20
.equ C_CONSUMED,   24
.equ C_LAST_SEC,   32
.equ C_BODY_PTR,   40
.equ C_BODY_LEN,   48
.equ C_BODY_SENT,  56
.equ C_TX_HDR,     64
.equ C_RX_BUF,     2112

.section .text
.globl _start

_start:
    mov (%rsp), %rdi
    lea 8(%rsp), %rsi
    and $-16, %rsp
    call sx_main
    mov %rax, %rdi
    mov $SYS_EXIT_GROUP, %eax
    syscall
    ud2

err_print: # rdi=ptr, rsi=len
    mov %rsi, %rdx
    mov %rdi, %rsi
    mov $2, %edi
    mov $SYS_WRITE, %eax
    syscall
    ret

# Parse decimal u32 up to max in edx. rdi=str_ptr, rsi=end_char -> rax=val, rdi=next (or rax=-1).
parse_dec:
    xor %eax, %eax
    xor %ecx, %ecx
.Lpd_lp:
    movzbl (%rdi), %r8d
    cmp %sil, %r8b
    je .Lpd_done
    test %r8b, %r8b
    jz .Lpd_done
    sub $48, %r8d
    cmp $9, %r8d
    ja .Lpd_bad
    imul $10, %rax
    add %r8, %rax
    cmp %rdx, %rax
    ja .Lpd_bad
    inc %rdi
    inc %ecx
    cmp $5, %ecx
    ja .Lpd_bad
    jmp .Lpd_lp
.Lpd_done:
    test %ecx, %ecx
    jz .Lpd_bad
    ret
.Lpd_bad:
    mov $-1, %rax
    ret

# Parse "[A.B.C.D:]PORT" -> rdi=cstr, rsi=&ip_be (u32), rdx=&port_be (u16) -> eax (1/0).
parse_bind:
    push %rbx
    push %r12
    push %r13
    mov %rdi, %r12
    mov %rsi, %r13
    mov %rdx, %rbx
    # Check if ':' is present.
    mov %r12, %rcx
.Lpb_scan:
    movzbl (%rcx), %eax
    test %al, %al
    jz .Lpb_port_only
    cmp $58, %al
    je .Lpb_ip
    inc %rcx
    jmp .Lpb_scan
.Lpb_port_only:
    movl $0, (%r13)         # 0.0.0.0
    mov %r12, %rdi
    xor %esi, %esi
    mov $65535, %edx
    call parse_dec
    test %rax, %rax
    jle .Lpb_fail
    cmpb $0, (%rdi)
    jne .Lpb_fail
    xchg %al, %ah
    mov %ax, (%rbx)
    mov $1, %eax
    jmp .Lpb_out
.Lpb_ip:
    mov %r12, %rdi
    xor %r9d, %r9d
    mov $3, %r10d
.Lpb_oct:
    mov $46, %esi
    test %r10d, %r10d
    jnz .Lpb_od
    mov $58, %esi
.Lpb_od:
    push %r9; push %r10
    mov $255, %edx
    call parse_dec
    pop %r10; pop %r9
    test %rax, %rax
    js .Lpb_fail
    movzbl (%rdi), %ecx
    test %r10d, %r10d
    jnz .Lpb_dot
    cmp $58, %ecx
    jne .Lpb_fail
    jmp .Lpb_sh
.Lpb_dot:
    cmp $46, %ecx
    jne .Lpb_fail
.Lpb_sh:
    shl $8, %r9d
    or %eax, %r9d
    inc %rdi
    dec %r10d
    jns .Lpb_oct
    bswap %r9d
    mov %r9d, (%r13)
    xor %esi, %esi
    mov $65535, %edx
    call parse_dec
    test %rax, %rax
    jle .Lpb_fail
    cmpb $0, (%rdi)
    jne .Lpb_fail
    xchg %al, %ah
    mov %ax, (%rbx)
    mov $1, %eax
    jmp .Lpb_out
.Lpb_fail:
    xor %eax, %eax
.Lpb_out:
    pop %r13
    pop %r12
    pop %rbx
    ret

# Compute slot pointer: rdi=state*, esi=idx -> rax=slot*.
slot_ptr:
    mov %esi, %eax
    imul $SLOT_SIZE, %rax
    lea S_SLOTS_BASE(%rdi,%rax), %rax
    ret

# Load & validate SXPK bundle at path rsi into state rdi -> eax (1/0).
load_pack:
    push %rbp
    mov %rsp, %rbp
    sub $288, %rsp
    push %rbx
    push %r12
    push %r13
    push %r14
    push %r15
    mov %rdi, %r15          # state*
    mov %rsi, %r12          # path

    mov $SYS_OPENAT, %eax
    mov $AT_FDCWD, %rdi
    mov %r12, %rsi
    mov $(O_RDONLY | O_CLOEXEC), %edx
    xor %r10d, %r10d
    syscall
    test %rax, %rax
    js .Llp_fail
    mov %rax, %r13          # fd

    # statx(fd, "", AT_EMPTY_PATH, STATX_TYPE|STATX_SIZE, &stx)
    lea -256(%rbp), %r8
    movb $0, -264(%rbp)
    mov $SYS_STATX, %eax
    mov %r13, %rdi
    lea -264(%rbp), %rsi
    mov $AT_EMPTY_PATH, %edx
    mov $(STATX_TYPE | STATX_SIZE), %r10d
    syscall
    test %rax, %rax
    jnz .Llp_close_fail
    movl -256(%rbp), %eax   # stx_mask
    and $(STATX_TYPE | STATX_SIZE), %eax
    cmp $(STATX_TYPE | STATX_SIZE), %eax
    jne .Llp_close_fail
    movzwl -228(%rbp), %eax # stx_mode
    and $0xf000, %eax
    cmp $0x8000, %eax
    jne .Llp_close_fail
    mov -216(%rbp), %r14    # stx_size
    cmp $32, %r14
    jb .Llp_close_fail

    # mmap(0, size, PROT_READ, MAP_PRIVATE, fd, 0)
    mov $SYS_MMAP, %eax
    xor %edi, %edi
    mov %r14, %rsi
    mov $PROT_READ, %edx
    mov $MAP_PRIVATE, %r10d
    mov %r13, %r8
    xor %r9d, %r9d
    syscall
    push %rax
    mov $SYS_CLOSE, %eax
    mov %r13, %rdi
    syscall
    pop %rbx                # pack ptr
    cmp $-4096, %rbx
    jae .Llp_fail

    # Validate header magic, version, flags, total_size, and entry_count via proved sx_pp_pack_header_safe.
    cmpl $SXPK_MAGIC, 0(%rbx)
    jne .Llp_fail
    cmpl $1, 4(%rbx)
    jne .Llp_fail
    movl 8(%rbx), %r12d     # entry_count
    cmpl $0, 12(%rbx)
    jne .Llp_fail
    mov 24(%rbx), %rax      # header.total_size
    cmp %r14, %rax
    jne .Llp_fail
    mov %r12, %rdi
    mov %r14, %rsi
    call sx_pp_pack_header_safe
    test %rax, %rax
    jz .Llp_fail
    mov 16(%rbx), %rax      # not_found_idx
    cmp $-1, %rax
    je .Llp_nf_ok
    cmp %r12, %rax
    jae .Llp_fail
.Llp_nf_ok:
    mov %rbx, S_PACK_PTR(%r15)
    mov %r14, S_PACK_SIZE(%r15)
    mov %r12, S_ENTRY_CNT(%r15)
    mov %r12, %rax
    shl $6, %rax
    add $32, %rax
    mov %rax, S_DATA_START(%r15)
    mov 16(%rbx), %rax
    mov %rax, S_NF_IDX(%r15)

    # Validate every entry's path/body/etag slice bounds via sx_pp_pack_entry_safe + strict sort order.
    xor %r13d, %r13d
.Llp_ent:
    cmp %r12, %r13
    jae .Llp_ok
    mov %r13, %rax
    shl $6, %rax
    lea 32(%rbx,%rax), %r8
    push %r8
    # path_off, path_len
    movl 0(%r8), %edi; movl 4(%r8), %esi; mov %r14, %rdx; mov S_DATA_START(%r15), %rcx
    call sx_pp_pack_entry_safe
    test %rax, %rax; jz .Llp_ent_fail
    mov (%rsp), %r8
    # body_off, body_len
    mov 8(%r8), %rdi; mov 16(%r8), %rsi; mov %r14, %rdx; mov S_DATA_START(%r15), %rcx
    call sx_pp_pack_entry_safe
    test %rax, %rax; jz .Llp_ent_fail
    mov (%rsp), %r8
    # etag_off, etag_len
    mov 24(%r8), %rdi; movl 32(%r8), %esi; mov %r14, %rdx; mov S_DATA_START(%r15), %rcx
    call sx_pp_pack_entry_safe
    test %rax, %rax; jz .Llp_ent_fail
    mov (%rsp), %r8
    # ctype_id < 16
    cmpl $16, 36(%r8)
    jae .Llp_ent_fail
    pop %r8
    # Verify strict ascending order vs previous entry.
    test %r13, %r13
    jz .Llp_next
    lea -64(%r8), %r9
    movl 0(%r9), %edi; add %rbx, %rdi; movl 4(%r9), %esi
    movl 0(%r8), %edx; add %rbx, %rdx; movl 4(%r8), %ecx
    # Inline bytewise compare.
    mov %rsi, %r10
    cmp %rcx, %r10
    jbe .Llp_cm
    mov %rcx, %r10
.Llp_cm:
    xor %r11d, %r11d
.Llp_cl:
    cmp %r10, %r11
    jae .Llp_clen
    movzbl (%rdi,%r11), %eax
    movzbl (%rdx,%r11), %r8d
    cmp %r8d, %eax
    jb .Llp_next
    ja .Llp_fail
    inc %r11
    jmp .Llp_cl
.Llp_clen:
    cmp %rcx, %rsi
    jae .Llp_fail
.Llp_next:
    inc %r13
    jmp .Llp_ent
.Llp_ent_fail:
    pop %r8
    jmp .Llp_fail
.Llp_close_fail:
    mov $SYS_CLOSE, %eax
    mov %r13, %rdi
    syscall
.Llp_fail:
    xor %eax, %eax
    jmp .Llp_out
.Llp_ok:
    mov $1, %eax
.Llp_out:
    pop %r15; pop %r14; pop %r13; pop %r12; pop %rbx
    leave
    ret

# Close slot idx=esi in state rdi=r15.
close_slot:
    push %rbx
    push %r12
    mov %esi, %r12d
    mov %r15, %rdi
    call slot_ptr
    mov %rax, %rbx
    movl C_FD(%rbx), %edi
    test %edi, %edi
    js .Lcs_done
    push %rdi
    mov $SYS_EPOLL_CTL, %eax
    movl S_EPOLL_FD(%r15), %edi
    mov $EPOLL_CTL_DEL, %esi
    pop %rdx
    push %rdx
    xor %r10d, %r10d
    syscall
    pop %rdi
    mov $SYS_CLOSE, %eax
    syscall
    movl $-1, C_FD(%rbx)
    movl $0, C_STATE(%rbx)
    decl S_ACTIVE(%r15)
.Lcs_done:
    pop %r12
    pop %rbx
    ret

# Update epoll registration for slot idx=esi, events=edx (r15=state*).
mod_slot_ev:
    sub $16, %rsp
    movl %edx, 0(%rsp)      # epoll_event.events
    mov %esi, %eax
    inc %rax                # user_data = slot_idx + 1 (0=listener, -1=signalfd)
    mov %rax, 4(%rsp)       # epoll_event.data (packed @ offset 4!)
    mov %r15, %rdi
    call slot_ptr
    movl C_FD(%rax), %edx
    mov $SYS_EPOLL_CTL, %eax
    movl S_EPOLL_FD(%r15), %edi
    mov $EPOLL_CTL_MOD, %esi
    mov %rsp, %r10
    syscall
    add $16, %rsp
    ret

# Handle writing response on slot idx=esi (r15=state*).
drive_write:
    push %rbp
    mov %rsp, %rbp
    sub $96, %rsp
    push %rbx
    push %r12
    mov %esi, %r12d
    mov %r15, %rdi
    call slot_ptr
    mov %rax, %rbx
.Ldw_loop:
    # Build iovec[2] for remaining header + remaining body.
    xor %r8d, %r8d          # iovcnt
    movl C_HDR_LEN(%rbx), %eax
    movl C_HDR_SENT(%rbx), %ecx
    sub %ecx, %eax
    jz .Ldw_body
    lea C_TX_HDR(%rbx,%rcx), %rdx
    mov %rdx, -32(%rbp)
    mov %rax, -24(%rbp)
    mov $1, %r8d
.Ldw_body:
    mov C_BODY_LEN(%rbx), %rax
    mov C_BODY_SENT(%rbx), %rcx
    sub %rcx, %rax
    jz .Ldw_send
    mov C_BODY_PTR(%rbx), %rdx
    add %rcx, %rdx
    mov %r8, %r9
    shl $4, %r9
    mov %rdx, -32(%rbp,%r9)
    mov %rax, -24(%rbp,%r9)
    inc %r8d
.Ldw_send:
    test %r8d, %r8d
    jz .Ldw_finished
    # struct msghdr @ -96(%rbp)
    xor %eax, %eax
    mov %rax, -96(%rbp)
    mov %rax, -88(%rbp)
    lea -32(%rbp), %rcx
    mov %rcx, -80(%rbp)
    mov %r8, -72(%rbp)
    mov %rax, -64(%rbp)
    mov %rax, -56(%rbp)
    mov %rax, -48(%rbp)
    mov $SYS_SENDMSG, %eax
    movl C_FD(%rbx), %edi
    lea -96(%rbp), %rsi
    mov $MSG_NOSIGNAL, %edx
    syscall
    cmp $-4, %rax           # -EINTR
    je .Ldw_loop
    cmp $-11, %rax          # -EAGAIN
    je .Ldw_wait_out
    test %rax, %rax
    jle .Ldw_close
    # Advance sent counters by rax bytes.
    mov S_NOW_SEC(%r15), %rcx
    mov %rcx, C_LAST_SEC(%rbx)
    movl C_HDR_LEN(%rbx), %ecx
    movl C_HDR_SENT(%rbx), %edx
    sub %edx, %ecx
    cmp %rax, %rcx
    jbe .Ldw_hdr_done
    addl %eax, C_HDR_SENT(%rbx)
    jmp .Ldw_loop
.Ldw_hdr_done:
    addl %ecx, C_HDR_SENT(%rbx)
    sub %rcx, %rax
    add %rax, C_BODY_SENT(%rbx)
    jmp .Ldw_loop
.Ldw_wait_out:
    mov %r12d, %esi
    mov $(EPOLLOUT | EPOLLRDHUP), %edx
    call mod_slot_ev
    jmp .Ldw_out
.Ldw_finished:
    # Keep-Alive only if allowed and not draining.
    cmpl $0, C_KEEP_ALIVE(%rbx)
    je .Ldw_close
    cmpl $0, S_DRAINING(%r15)
    jne .Ldw_close
    # Shift any pipelined tail bytes to start of C_RX_BUF.
    movl C_RX_LEN(%rbx), %ecx
    movl C_CONSUMED(%rbx), %edx
    sub %edx, %ecx
    movl %ecx, C_RX_LEN(%rbx)
    movl $0, C_CONSUMED(%rbx)
    movl $1, C_STATE(%rbx)
    test %ecx, %ecx
    jz .Ldw_rearm_in
    lea C_RX_BUF(%rbx), %rdi
    lea (%rdi,%rdx), %rsi
    rep movsb
    mov %r15, %rdi
    mov %rbx, %rsi
    call http_try_process
    test %eax, %eax
    jz .Ldw_rearm_in
    movl $2, C_STATE(%rbx)
    jmp .Ldw_loop
.Ldw_rearm_in:
    mov %r12d, %esi
    mov $(EPOLLIN | EPOLLRDHUP), %edx
    call mod_slot_ev
    jmp .Ldw_out
.Ldw_close:
    mov %r12d, %esi
    call close_slot
.Ldw_out:
    pop %r12
    pop %rbx
    leave
    ret

# Handle readable client slot idx=esi (r15=state*).
drive_read:
    push %rbx
    push %r12
    mov %esi, %r12d
    mov %r15, %rdi
    call slot_ptr
    mov %rax, %rbx
    movl C_RX_LEN(%rbx), %ecx
    mov $8192, %edx
    sub %ecx, %edx
    jle .Ldr_close
    lea C_RX_BUF(%rbx,%rcx), %rsi
    mov $SYS_RECVFROM, %eax
    movl C_FD(%rbx), %edi
    xor %r10d, %r10d
    xor %r8d, %r8d
    xor %r9d, %r9d
    syscall
    cmp $-4, %rax
    je .Ldr_out
    cmp $-11, %rax
    je .Ldr_out
    test %rax, %rax
    jle .Ldr_close
    addl %eax, C_RX_LEN(%rbx)
    mov S_NOW_SEC(%r15), %rcx
    mov %rcx, C_LAST_SEC(%rbx)
    mov %r15, %rdi
    mov %rbx, %rsi
    call http_try_process
    test %eax, %eax
    jz .Ldr_out
    movl $2, C_STATE(%rbx)
    mov %r12d, %esi
    call drive_write
    jmp .Ldr_out
.Ldr_close:
    mov %r12d, %esi
    call close_slot
.Ldr_out:
    pop %r12
    pop %rbx
    ret

# Accept pending TCP connections while free slots exist (r15=state*).
drive_accept:
    push %rbx
    push %r12
.Lda_lp:
    mov $SYS_ACCEPT4, %eax
    movl S_LISTEN_FD(%r15), %edi
    xor %esi, %esi
    xor %edx, %edx
    mov $(SOCK_NONBLOCK | SOCK_CLOEXEC), %r10d
    syscall
    cmp $-11, %rax
    je .Lda_out
    cmp $-4, %rax
    je .Lda_lp
    test %rax, %rax
    js .Lda_out
    mov %rax, %r12          # client fd
    # Find free slot.
    xor %ebx, %ebx
.Lda_find:
    cmp $MAX_CONNS, %ebx
    jae .Lda_full
    mov %r15, %rdi
    mov %ebx, %esi
    call slot_ptr
    cmpl $0, C_STATE(%rax)
    je .Lda_take
    inc %ebx
    jmp .Lda_find
.Lda_full:
    mov $SYS_CLOSE, %eax
    mov %r12, %rdi
    syscall
    jmp .Lda_out
.Lda_take:
    movl %r12d, C_FD(%rax)
    movl $1, C_STATE(%rax)
    movl $0, C_RX_LEN(%rax)
    movl $0, C_CONSUMED(%rax)
    movl $0, C_HDR_LEN(%rax)
    movl $0, C_HDR_SENT(%rax)
    movl $0, C_KEEP_ALIVE(%rax)
    movq $0, C_BODY_LEN(%rax)
    movq $0, C_BODY_SENT(%rax)
    mov S_NOW_SEC(%r15), %rcx
    mov %rcx, C_LAST_SEC(%rax)
    incl S_ACTIVE(%r15)
    sub $16, %rsp
    movl $(EPOLLIN | EPOLLRDHUP), 0(%rsp)
    mov %rbx, %rcx
    inc %rcx
    mov %rcx, 4(%rsp)
    mov $SYS_EPOLL_CTL, %eax
    movl S_EPOLL_FD(%r15), %edi
    mov $EPOLL_CTL_ADD, %esi
    mov %r12, %rdx
    mov %rsp, %r10
    syscall
    add $16, %rsp
    jmp .Lda_lp
.Lda_out:
    pop %r12
    pop %rbx
    ret

sx_main:
    push %rbp
    mov %rsp, %rbp
    sub $96, %rsp
    push %rbx
    push %r12
    push %r13
    push %r14
    push %r15
    mov %rdi, %r12          # argc
    mov %rsi, %r13          # argv

    cmp $3, %r12
    jne .Lm_bad_args
    mov 8(%r13), %rdi
    lea -16(%rbp), %rsi     # ip_be
    lea -20(%rbp), %rdx     # port_be
    call parse_bind
    test %eax, %eax
    jz .Lm_bad_args

    # Ignore SIGPIPE so closed client sockets never terminate the process.
    xor %eax, %eax
    movq $1, -64(%rbp)      # SIG_IGN
    mov %rax, -56(%rbp)
    mov %rax, -48(%rbp)
    mov %rax, -40(%rbp)
    mov $SYS_RT_SIGACTION, %eax
    mov $13, %edi
    lea -64(%rbp), %rsi
    xor %edx, %edx
    mov $8, %r10d
    syscall

    # Allocate state + connection arena via anonymous mmap (zero writable globals).
    mov $SYS_MMAP, %eax
    xor %edi, %edi
    mov $STATE_SIZE, %rsi
    mov $(PROT_READ | PROT_WRITE), %edx
    mov $(MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE), %r10d
    mov $-1, %r8
    xor %r9d, %r9d
    syscall
    cmp $-4096, %rax
    jae .Lm_os_err
    mov %rax, %r15
    # Mark all slots free (fd = -1).
    xor %ecx, %ecx
.Lm_init_slots:
    cmp $MAX_CONNS, %ecx
    jae .Lm_load
    mov %rcx, %rax
    imul $SLOT_SIZE, %rax
    movl $-1, S_SLOTS_BASE(%r15,%rax)
    inc %ecx
    jmp .Lm_init_slots

.Lm_load:
    mov %r15, %rdi
    mov 16(%r13), %rsi
    call load_pack
    test %eax, %eax
    jz .Lm_pack_err

    # Block SIGTERM (15) and SIGINT (2), create signalfd4.
    movq $0x4002, -32(%rbp)
    mov $SYS_RT_SIGPROCMASK, %eax
    xor %edi, %edi          # SIG_BLOCK
    lea -32(%rbp), %rsi
    xor %edx, %edx
    mov $8, %r10d
    syscall
    mov $SYS_SIGNALFD4, %eax
    mov $-1, %edi
    lea -32(%rbp), %rsi
    mov $8, %edx
    mov $(O_NONBLOCK | O_CLOEXEC), %r10d
    syscall
    test %rax, %rax
    js .Lm_os_err
    movl %eax, S_SIG_FD(%r15)

    # Create TCP listener socket.
    mov $SYS_SOCKET, %eax
    mov $AF_INET, %edi
    mov $(SOCK_STREAM | SOCK_NONBLOCK | SOCK_CLOEXEC), %esi
    mov $IPPROTO_TCP, %edx
    syscall
    test %rax, %rax
    js .Lm_os_err
    movl %eax, S_LISTEN_FD(%r15)
    movl $1, -24(%rbp)
    mov $SYS_SETSOCKOPT, %eax
    movl S_LISTEN_FD(%r15), %edi
    mov $SOL_SOCKET, %esi
    mov $SO_REUSEADDR, %edx
    lea -24(%rbp), %r10
    mov $4, %r8d
    syscall
    movw $AF_INET, -80(%rbp)
    movw -20(%rbp), %ax
    movw %ax, -78(%rbp)
    movl -16(%rbp), %eax
    movl %eax, -76(%rbp)
    movq $0, -72(%rbp)
    mov $SYS_BIND, %eax
    movl S_LISTEN_FD(%r15), %edi
    lea -80(%rbp), %rsi
    mov $16, %edx
    syscall
    test %rax, %rax
    js .Lm_os_err
    mov $SYS_LISTEN, %eax
    movl S_LISTEN_FD(%r15), %edi
    mov $1024, %esi
    syscall
    test %rax, %rax
    js .Lm_os_err

    # Create epoll instance and register listener (data=0) + signalfd (data=-1).
    mov $SYS_EPOLL_CREATE1, %eax
    mov $O_CLOEXEC, %edi
    syscall
    test %rax, %rax
    js .Lm_os_err
    movl %eax, S_EPOLL_FD(%r15)
    movl $EPOLLIN, -96(%rbp)
    movq $0, -92(%rbp)
    mov $SYS_EPOLL_CTL, %eax
    movl S_EPOLL_FD(%r15), %edi
    mov $EPOLL_CTL_ADD, %esi
    movl S_LISTEN_FD(%r15), %edx
    lea -96(%rbp), %r10
    syscall
    movl $EPOLLIN, -96(%rbp)
    movq $-1, -92(%rbp)
    mov $SYS_EPOLL_CTL, %eax
    movl S_EPOLL_FD(%r15), %edi
    mov $EPOLL_CTL_ADD, %esi
    movl S_SIG_FD(%r15), %edx
    lea -96(%rbp), %r10
    syscall

.Lm_loop:
    # Refresh monotonic second clock.
    mov $SYS_CLOCK_GETTIME, %eax
    mov $1, %edi
    lea -80(%rbp), %rsi
    syscall
    mov -80(%rbp), %rax
    mov %rax, S_NOW_SEC(%r15)

    # Check graceful drain exit via proved sx_pp_drain_done.
    movl S_DRAINING(%r15), %edi
    movl S_ACTIVE(%r15), %esi
    call sx_pp_drain_done
    test %rax, %rax
    jnz .Lm_exit_ok

    # Sweep idle connections if any active.
    cmpl $0, S_ACTIVE(%r15)
    je .Lm_wait
    xor %r12d, %r12d
.Lm_sweep:
    cmp $MAX_CONNS, %r12d
    jae .Lm_wait
    mov %r15, %rdi
    mov %r12d, %esi
    call slot_ptr
    cmpl $0, C_STATE(%rax)
    je .Lm_sw_n
    mov S_NOW_SEC(%r15), %rcx
    sub C_LAST_SEC(%rax), %rcx
    cmp $IDLE_TIMEOUT_SEC, %rcx
    jb .Lm_sw_n
    mov %r12d, %esi
    call close_slot
.Lm_sw_n:
    inc %r12d
    jmp .Lm_sweep

.Lm_wait:
    mov $SYS_EPOLL_WAIT, %eax
    movl S_EPOLL_FD(%r15), %edi
    lea S_EVENTS(%r15), %rsi
    mov $64, %edx
    mov $1000, %r10d
    syscall
    cmp $-4, %rax
    je .Lm_loop
    test %rax, %rax
    js .Lm_os_err
    mov %eax, %r13d         # nfds
    xor %r14d, %r14d
.Lm_ev:
    cmp %r13d, %r14d
    jae .Lm_loop
    mov %r14d, %eax
    imul $12, %eax
    lea S_EVENTS(%r15,%rax), %rbx
    movl 0(%rbx), %r12d     # events
    mov 4(%rbx), %rbx       # data
    cmp $0, %rbx
    je .Lm_ev_accept
    cmp $-1, %rbx
    je .Lm_ev_sig
    lea -1(%rbx), %esi      # slot_idx
    test $(EPOLLERR | EPOLLHUP), %r12d
    jnz .Lm_ev_close
    test $EPOLLOUT, %r12d
    jnz .Lm_ev_write
    test $(EPOLLIN | EPOLLRDHUP), %r12d
    jz .Lm_ev_next
    call drive_read
    jmp .Lm_ev_next
.Lm_ev_write:
    call drive_write
    jmp .Lm_ev_next
.Lm_ev_close:
    call close_slot
    jmp .Lm_ev_next
.Lm_ev_accept:
    cmpl $0, S_DRAINING(%r15)
    jne .Lm_ev_next
    call drive_accept
    jmp .Lm_ev_next
.Lm_ev_sig:
    mov $SYS_READ, %eax
    movl S_SIG_FD(%r15), %edi
    lea S_SIGINFO(%r15), %rsi
    mov $128, %edx
    syscall
    cmpl $0, S_DRAINING(%r15)
    jne .Lm_ev_next
    movl $1, S_DRAINING(%r15)
    # Remove and close listener so no new connections arrive during drain.
    mov $SYS_EPOLL_CTL, %eax
    movl S_EPOLL_FD(%r15), %edi
    mov $EPOLL_CTL_DEL, %esi
    movl S_LISTEN_FD(%r15), %edx
    xor %r10d, %r10d
    syscall
    mov $SYS_CLOSE, %eax
    movl S_LISTEN_FD(%r15), %edi
    syscall
.Lm_ev_next:
    inc %r14d
    jmp .Lm_ev

.Lm_exit_ok:
    xor %eax, %eax
    jmp .Lm_out
.Lm_bad_args:
    lea s_msg_err_args(%rip), %rdi; mov $43, %esi; call err_print
    mov $64, %eax; jmp .Lm_out
.Lm_pack_err:
    lea s_msg_err_pack(%rip), %rdi; mov $41, %esi; call err_print
    mov $78, %eax; jmp .Lm_out
.Lm_os_err:
    lea s_msg_err_os(%rip), %rdi; mov $40, %esi; call err_print
    mov $71, %eax
.Lm_out:
    pop %r15; pop %r14; pop %r13; pop %r12; pop %rbx
    leave
    ret

.section .note.GNU-stack,"",@progbits
