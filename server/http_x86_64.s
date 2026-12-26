# Freestanding x86-64 HTTP/1.1 parser, anti-smuggling gate, SXPK binary search,
# ETag If-None-Match validator, and response serializer. Zero C, zero libc, zero globals.
# Calls proved pure-Silex functions from server/policy.sx (`libpolicy.a`).

.equ S_PACK_PTR,   0
.equ S_ENTRY_CNT,  16
.equ S_NF_IDX,     32
.equ S_DRAINING,   52

.equ C_RX_LEN,     8
.equ C_HDR_LEN,    12
.equ C_HDR_SENT,   16
.equ C_KEEP_ALIVE, 20
.equ C_CONSUMED,   24
.equ C_BODY_PTR,   40
.equ C_BODY_LEN,   48
.equ C_BODY_SENT,  56
.equ C_TX_HDR,     64
.equ C_RX_BUF,     2112

.equ FLAG_CORS_JSON, 16

.section .text
.globl http_try_process

# Copy rdx bytes from rsi to rdi; returns advanced rdi in rax.
buf_copy:
    mov %rdi, %rax
    test %rdx, %rdx
    jz .Lbc_done
    mov %rdx, %rcx
    rep movsb
    mov %rdi, %rax
.Lbc_done:
    ret

# Format u64 in rsi as decimal ASCII at rdi; returns advanced rdi in rax.
fmt_u64:
    sub $32, %rsp
    lea 32(%rsp), %r9
    mov %rsi, %rax
    mov $10, %r8d
.Lfu_loop:
    xor %edx, %edx
    div %r8
    add $48, %dl
    dec %r9
    mov %dl, (%r9)
    test %rax, %rax
    jnz .Lfu_loop
.Lfu_cp:
    lea 32(%rsp), %rcx
    cmp %rcx, %r9
    jae .Lfu_done
    mov (%r9), %al
    mov %al, (%rdi)
    inc %r9
    inc %rdi
    jmp .Lfu_cp
.Lfu_done:
    mov %rdi, %rax
    add $32, %rsp
    ret

# Case-sensitive memeq(rdi, rsi, rdx) -> eax (1/0).
mem_eq:
    xor %ecx, %ecx
.Lme_lp:
    cmp %rdx, %rcx
    jae .Lme_yes
    mov (%rdi,%rcx), %al
    cmp (%rsi,%rcx), %al
    jne .Lme_no
    inc %rcx
    jmp .Lme_lp
.Lme_yes:
    mov $1, %eax
    ret
.Lme_no:
    xor %eax, %eax
    ret

# Case-insensitive ASCII compare: rdi=input, rsi=lowercase lit, rdx=len -> eax (1/0).
mem_eq_ci:
    xor %ecx, %ecx
.Lmec_lp:
    cmp %rdx, %rcx
    jae .Lme_yes
    movzbl (%rdi,%rcx), %eax
    cmp $65, %al
    jb .Lmec_c
    cmp $90, %al
    ja .Lmec_c
    add $32, %al
.Lmec_c:
    cmp (%rsi,%rcx), %al
    jne .Lme_no
    inc %rcx
    jmp .Lmec_lp

# Compare two byte slices lexicographically: (rdi, rsi) vs (rdx, rcx) -> eax (<0, 0, >0).
slice_cmp:
    mov %rsi, %r8
    cmp %rcx, %r8
    jbe .Lsc_min
    mov %rcx, %r8
.Lsc_min:
    xor %r9d, %r9d
.Lsc_lp:
    cmp %r8, %r9
    jae .Lsc_len
    movzbl (%rdi,%r9), %eax
    movzbl (%rdx,%r9), %r10d
    cmp %r10d, %eax
    jne .Lsc_diff
    inc %r9
    jmp .Lsc_lp
.Lsc_diff:
    sub %r10d, %eax
    ret
.Lsc_len:
    cmp %rcx, %rsi
    jb .Lsc_lt
    ja .Lsc_gt
    xor %eax, %eax
    ret
.Lsc_lt:
    mov $-1, %eax
    ret
.Lsc_gt:
    mov $1, %eax
    ret

# Check if comma-separated header value (rdi, rsi) contains ASCII token (rdx, rcx) case-insensitively.
hdr_has_token:
    push %rbx
    push %r12
    push %r13
    push %r14
    mov %rdi, %r12      # cur
    lea (%rdi,%rsi), %r13 # end
    mov %rdx, %r14      # token
    mov %rcx, %rbx      # token_len
.Lhht_skip:
    cmp %r13, %r12
    jae .Lhht_no
    movzbl (%r12), %eax
    cmp $32, %al
    je .Lhht_adv
    cmp $9, %al
    je .Lhht_adv
    cmp $44, %al
    je .Lhht_adv
    mov %r12, %rdi
.Lhht_end:
    cmp %r13, %r12
    jae .Lhht_chk
    movzbl (%r12), %eax
    cmp $32, %al
    je .Lhht_chk
    cmp $9, %al
    je .Lhht_chk
    cmp $44, %al
    je .Lhht_chk
    inc %r12
    jmp .Lhht_end
.Lhht_chk:
    mov %r12, %rax
    sub %rdi, %rax
    cmp %rbx, %rax
    jne .Lhht_skip
    mov %r14, %rsi
    mov %rbx, %rdx
    call mem_eq_ci
    test %eax, %eax
    jnz .Lhht_yes
    jmp .Lhht_skip
.Lhht_adv:
    inc %r12
    jmp .Lhht_skip
.Lhht_yes:
    mov $1, %eax
    pop %r14
    pop %r13
    pop %r12
    pop %rbx
    ret
.Lhht_no:
    xor %eax, %eax
    pop %r14
    pop %r13
    pop %r12
    pop %rbx
    ret

# Weak HTTP If-None-Match check: (val_ptr=rdi, val_len=rsi, etag_ptr=rdx, etag_len=rcx) -> eax (1/0).
inm_matches:
    push %rbx
    push %r12
    push %r13
    push %r14
    mov %rdi, %r12
    lea (%rdi,%rsi), %r13
    mov %rdx, %r14
    mov %rcx, %rbx
.Linm_skip:
    cmp %r13, %r12
    jae .Linm_no
    movzbl (%r12), %eax
    cmp $32, %al
    je .Linm_adv
    cmp $9, %al
    je .Linm_adv
    cmp $44, %al
    je .Linm_adv
    # Wildcard '*'
    cmp $42, %al
    jne .Linm_item
    lea 1(%r12), %rcx
    cmp %r13, %rcx
    jae .Linm_yes
    movzbl (%rcx), %eax
    cmp $32, %al
    je .Linm_yes
    cmp $9, %al
    je .Linm_yes
    cmp $44, %al
    je .Linm_yes
.Linm_item:
    # Optional weak prefix W/
    mov %r12, %rdi
    mov %r13, %rax
    sub %r12, %rax
    cmp $2, %rax
    jb .Linm_scan
    cmpb $87, (%rdi)
    jne .Linm_scan
    cmpb $47, 1(%rdi)
    jne .Linm_scan
    add $2, %rdi
.Linm_scan:
    mov %rdi, %rcx
.Linm_e:
    cmp %r13, %rcx
    jae .Linm_cmp
    movzbl (%rcx), %eax
    cmp $44, %al
    je .Linm_cmp
    cmp $32, %al
    je .Linm_cmp
    cmp $9, %al
    je .Linm_cmp
    inc %rcx
    jmp .Linm_scan_cont
.Linm_scan_cont:
    jmp .Linm_e
.Linm_cmp:
    mov %rcx, %r12
    sub %rdi, %rcx
    cmp %rbx, %rcx
    jne .Linm_skip
    mov %r14, %rsi
    mov %rbx, %rdx
    call mem_eq
    test %eax, %eax
    jnz .Linm_yes
    jmp .Linm_skip
.Linm_adv:
    inc %r12
    jmp .Linm_skip
.Linm_yes:
    mov $1, %eax
    pop %r14
    pop %r13
    pop %r12
    pop %rbx
    ret
.Linm_no:
    xor %eax, %eax
    pop %r14
    pop %r13
    pop %r12
    pop %rbx
    ret

# Append Content-Type header for ctype_id in esi to rdi; returns advanced rdi.
append_ctype:
    push %rbx
    push %r12
    mov %esi, %ebx
    lea s_h_ct(%rip), %rsi
    mov $14, %edx
    call buf_copy
    mov %rax, %rdi
    lea ct_entry(%rip), %r12
    xor %ecx, %ecx
.Lact_walk:
    movzbl (%r12), %edx
    cmp %ebx, %ecx
    je .Lact_emit
    lea 1(%r12,%rdx), %r12
    inc %ecx
    jmp .Lact_walk
.Lact_emit:
    lea 1(%r12), %rsi
    call buf_copy
    mov %rax, %rdi
    lea s_crlf(%rip), %rsi
    mov $2, %edx
    call buf_copy
    pop %r12
    pop %rbx
    ret

# Binary search SXPK table for uri_path (rdi, rsi). s=rdx -> returns entry ptr in rax or 0.
pack_lookup:
    push %rbx
    push %r12
    push %r13
    push %r14
    push %r15
    mov %rdi, %r12          # uri_ptr
    mov %rsi, %r13          # uri_len
    mov S_PACK_PTR(%rdx), %r14
    mov S_ENTRY_CNT(%rdx), %r15
    xor %ebx, %ebx          # lo = 0
.Lpl_lp:
    cmp %r15, %rbx
    jae .Lpl_miss
    mov %r15, %rax
    sub %rbx, %rax
    shr $1, %rax
    add %rbx, %rax          # mid
    push %rax
    shl $6, %rax
    lea 32(%r14,%rax), %r11 # entry ptr
    movl 0(%r11), %edx      # path_off
    movl 4(%r11), %ecx      # path_len
    add %r14, %rdx          # path_ptr
    mov %r12, %rdi
    mov %r13, %rsi
    push %r11
    call slice_cmp
    pop %r11
    pop %r10                # mid
    test %eax, %eax
    jz .Lpl_hit
    js .Lpl_left
    lea 1(%r10), %rbx       # lo = mid + 1
    jmp .Lpl_lp
.Lpl_left:
    mov %r10, %r15          # hi = mid
    jmp .Lpl_lp
.Lpl_hit:
    mov %r11, %rax
    jmp .Lpl_out
.Lpl_miss:
    xor %eax, %eax
.Lpl_out:
    pop %r15
    pop %r14
    pop %r13
    pop %r12
    pop %rbx
    ret

# Match Puzzled redirect (optional trailing '/'). (uri_ptr=rdi, uri_len=rsi) -> dst_ptr in rax, dst_len in rdx (or rax=0).
match_puzzled:
    push %rbx
    push %r12
    push %r13
    push %r14
    mov %rdi, %r12
    mov %rsi, %r13
    # Strip one optional trailing '/' for matching Puzzled routes.
    test %r13, %r13
    jz .Lmp_no
    cmpb $47, -1(%r12,%r13)
    jne .Lmp_go
    dec %r13
.Lmp_go:
    lea puzzled_redirects(%rip), %r14
.Lmp_lp:
    movzbl (%r14), %ebx     # src_len
    test %ebx, %ebx
    jz .Lmp_no
    lea 1(%r14), %rsi       # src_ptr
    lea 1(%r14,%rbx), %r8   # dst_len ptr
    movzbl (%r8), %r9d      # dst_len
    cmp %rbx, %r13
    jne .Lmp_next
    mov %r12, %rdi
    mov %rbx, %rdx
    push %r8
    push %r9
    call mem_eq
    pop %r9
    pop %r8
    test %eax, %eax
    jnz .Lmp_hit
.Lmp_next:
    lea 1(%r8,%r9), %r14
    jmp .Lmp_lp
.Lmp_hit:
    lea 1(%r8), %rax
    mov %r9, %rdx
    pop %r14
    pop %r13
    pop %r12
    pop %rbx
    ret
.Lmp_no:
    xor %eax, %eax
    xor %edx, %edx
    pop %r14
    pop %r13
    pop %r12
    pop %rbx
    ret

# Parse and respond to one complete HTTP/1.1 request in slot.
# rdi = state*, rsi = slot*
# Returns: 1 = response prepared in slot, 0 = need more bytes.
http_try_process:
    push %rbp
    mov %rsp, %rbp
    sub $128, %rsp
    push %rbx
    push %r12
    push %r13
    push %r14
    push %r15

    mov %rdi, %r15          # state*
    mov %rsi, %r14          # slot*
    lea C_RX_BUF(%r14), %r12
    movl C_RX_LEN(%r14), %r13d

    # Initialize all frame locals up front so early 400 paths are deterministic.
    xor %eax, %eax
    mov %rax, -24(%rbp)
    mov %rax, -32(%rbp)
    mov %rax, -56(%rbp)
    mov %rax, -64(%rbp)
    mov %rax, -72(%rbp)
    mov %rax, -80(%rbp)
    mov %rax, -88(%rbp)
    mov %rax, -96(%rbp)
    mov %rax, -104(%rbp)
    mov %rax, -112(%rbp)

    # Find "\r\n\r\n" header terminator.
    xor %ecx, %ecx
.Lfind_end:
    lea 3(%rcx), %eax
    cmp %r13d, %eax
    jae .Lneed_more
    cmpb $13, (%r12,%rcx)
    jne .Lfe_next
    cmpb $10, 1(%r12,%rcx)
    jne .Lfe_next
    cmpb $13, 2(%r12,%rcx)
    jne .Lfe_next
    cmpb $10, 3(%r12,%rcx)
    je .Lfound_end
.Lfe_next:
    inc %ecx
    jmp .Lfind_end
.Lneed_more:
    cmp $8192, %r13d
    jae .Lhdr_too_big
    xor %eax, %eax
    jmp .Lret
.Lhdr_too_big:
    movl %r13d, C_CONSUMED(%r14)
    jmp .Lsend_400

.Lfound_end:
    lea 4(%rcx), %eax
    movl %eax, C_CONSUMED(%r14)
    lea (%r12,%rcx), %rax
    mov %rax, -8(%rbp)      # hdr_end (points at final \r\n\r\n -> first \r\n)
    add $2, %rax
    mov %rax, -16(%rbp)     # hdr_stop (end of last header's \r\n)

    # Locals:
    # -24: method_code (0=GET,1=HEAD,2=OPT,3=other,4=bad)
    # -32: http_minor (0/1)
    # -40: uri_path ptr, -48: uri_path len
    # -56: has_host, -64: has_cl, -72: conn_close, -80: conn_ka
    # -88: inm_ptr, -96: inm_len
    # -104: entry_ptr (or 0), -112: flags
    xor %eax, %eax
    mov %rax, -56(%rbp)
    mov %rax, -64(%rbp)
    mov %rax, -72(%rbp)
    mov %rax, -80(%rbp)
    mov %rax, -88(%rbp)
    mov %rax, -96(%rbp)
    mov %rax, -104(%rbp)
    mov %rax, -112(%rbp)

    # Parse request line up to first \r\n.
    mov %r12, %rbx
.Lrl_cr:
    cmp -8(%rbp), %rbx
    ja .Lsend_400
    movzbl (%rbx), %eax
    cmp $10, %al
    je .Lsend_400
    cmp $13, %al
    je .Lrl_got_cr
    inc %rbx
    jmp .Lrl_cr
.Lrl_got_cr:
    cmpb $10, 1(%rbx)
    jne .Lsend_400
    mov %rbx, -120(%rbp)    # reqline_end

    # Method before first space.
    mov %r12, %rcx
.Lrl_sp1:
    cmp %rbx, %rcx
    jae .Lsend_400
    cmpb $32, (%rcx)
    je .Lrl_got_m
    inc %rcx
    jmp .Lrl_sp1
.Lrl_got_m:
    mov %rcx, %rsi
    sub %r12, %rsi          # method_len
    mov %r12, %rdi
    push %rcx
    # Reject empty or non-uppercase-ASCII HTTP methods (RFC 9110 token subset).
    test %rsi, %rsi
    jz .Lm_bad
    xor %r8d, %r8d
.Lm_chk_uc:
    cmp %rsi, %r8
    jae .Lm_cls
    movzbl (%r12,%r8), %eax
    cmp $65, %al
    jb .Lm_bad
    cmp $90, %al
    ja .Lm_bad
    inc %r8
    jmp .Lm_chk_uc
.Lm_cls:
    cmp $3, %rsi
    jne .Lm_n3
    lea s_m_get(%rip), %rsi
    mov $3, %edx
    call mem_eq
    test %eax, %eax
    jnz .Lm_get
    movq $3, -24(%rbp)
    jmp .Lm_done
.Lm_n3:
    cmp $4, %rsi
    jne .Lm_n4
    lea s_m_head(%rip), %rsi
    mov $4, %edx
    call mem_eq
    test %eax, %eax
    jnz .Lm_head
    movq $3, -24(%rbp)
    jmp .Lm_done
.Lm_n4:
    cmp $7, %rsi
    jne .Lm_other
    lea s_m_opt(%rip), %rsi
    mov $7, %edx
    call mem_eq
    test %eax, %eax
    jnz .Lm_opt
.Lm_other:
    movq $3, -24(%rbp)
    jmp .Lm_done
.Lm_get:
    movq $0, -24(%rbp); jmp .Lm_done
.Lm_head:
    movq $1, -24(%rbp); jmp .Lm_done
.Lm_opt:
    movq $2, -24(%rbp); jmp .Lm_done
.Lm_bad:
    movq $4, -24(%rbp)
.Lm_done:
    pop %rcx
    cmpq $4, -24(%rbp)
    je .Lsend_400

    # Request target after space until next space.
    lea 1(%rcx), %rdi
    mov %rdi, %rcx
.Lrl_sp2:
    cmp %rbx, %rcx
    jae .Lsend_400
    cmpb $32, (%rcx)
    je .Lrl_got_uri
    movzbl (%rcx), %eax
    cmp $33, %al
    jb .Lsend_400
    cmp $126, %al
    ja .Lsend_400
    cmp $35, %al            # reject '#' fragment
    je .Lsend_400
    inc %rcx
    jmp .Lrl_sp2
.Lrl_got_uri:
    mov %rcx, %rsi
    sub %rdi, %rsi          # total target len
    mov %rdi, -40(%rbp)
    # Verify version == "HTTP/1.1" or "HTTP/1.0"
    lea 1(%rcx), %r8
    mov %rbx, %r9
    sub %r8, %r9
    cmp $8, %r9
    jne .Lsend_400
    push %rdi
    push %rsi
    mov %r8, %rdi
    lea s_h11(%rip), %rsi
    mov $8, %edx
    call mem_eq
    test %eax, %eax
    jnz .Lv_11
    mov %r8, %rdi
    lea s_h10(%rip), %rsi
    mov $8, %edx
    call mem_eq
    test %eax, %eax
    jz .Lv_bad
    movq $0, -32(%rbp)
    jmp .Lv_ok
.Lv_11:
    movq $1, -32(%rbp)
.Lv_ok:
    pop %rsi
    pop %rdi
    # Split uri_path at first '?'
    xor %ecx, %ecx
.Luri_q:
    cmp %rsi, %rcx
    jae .Luri_len_ok
    cmpb $63, (%rdi,%rcx)
    je .Luri_len_ok
    inc %ecx
    jmp .Luri_q
.Luri_len_ok:
    mov %rcx, -48(%rbp)
    # Proved pure-Silex URI safety check (1..=1024, starts with '/', rejects '//').
    movzbl (%rdi), %esi
    xor %edx, %edx
    cmp $2, %rcx
    jb .Luri_call
    movzbl 1(%rdi), %edx
.Luri_call:
    mov %rcx, %rdi
    call sx_pp_uri_len_safe
    test %rax, %rax
    jz .Lsend_400

    # Parse headers line by line.
    mov -120(%rbp), %rbx
    add $2, %rbx
.Lhdr_lp:
    cmp -16(%rbp), %rbx
    jae .Lhdr_done
    # Reject obs-fold (space or tab at line start).
    movzbl (%rbx), %eax
    cmp $32, %al
    je .Lsend_400
    cmp $9, %al
    je .Lsend_400
    # Find \r\n end of header line.
    mov %rbx, %r8
.Lhl_end:
    cmp -16(%rbp), %r8
    jae .Lsend_400
    movzbl (%r8), %eax
    cmp $10, %al
    je .Lsend_400
    cmp $13, %al
    je .Lhl_cr
    inc %r8
    jmp .Lhl_end
.Lhl_cr:
    cmpb $10, 1(%r8)
    jne .Lsend_400
    # Find ':' inside [rbx, r8).
    mov %rbx, %r9
.Lhl_col:
    cmp %r8, %r9
    jae .Lsend_400
    movzbl (%r9), %eax
    cmp $58, %al
    je .Lhl_got_col
    # Reject whitespace or control in header name (RFC 9112 smuggling).
    cmp $33, %al
    jb .Lsend_400
    cmp $126, %al
    ja .Lsend_400
    inc %r9
    jmp .Lhl_col
.Lhl_got_col:
    mov %r9, %rdx
    sub %rbx, %rdx          # name_len
    test %rdx, %rdx
    jz .Lsend_400
    lea 1(%r9), %rdi        # val_start
    mov %r8, %rsi
    sub %rdi, %rsi          # val_len
.Lhl_ltrim:
    test %rsi, %rsi
    jz .Lhl_rtrim
    movzbl (%rdi), %eax
    cmp $32, %al
    je .Lhl_lt
    cmp $9, %al
    jne .Lhl_rtrim
.Lhl_lt:
    inc %rdi; dec %rsi; jmp .Lhl_ltrim
.Lhl_rtrim:
    test %rsi, %rsi
    jz .Lhl_cls
    movzbl -1(%rdi,%rsi), %eax
    cmp $32, %al
    je .Lhl_rt
    cmp $9, %al
    jne .Lhl_cls
.Lhl_rt:
    dec %rsi; jmp .Lhl_rtrim
.Lhl_cls:
    push %r8
    push %rdi
    push %rsi
    # Match header names.
    cmp $4, %rdx
    jne .Lh_n4
    mov %rbx, %rdi; lea s_hn_host(%rip), %rsi; call mem_eq_ci
    test %eax, %eax; jz .Lh_next
    pop %rsi; pop %rdi; pop %r8
    cmpq $0, -56(%rbp); jne .Lsend_400
    movq $1, -56(%rbp)
    jmp .Lh_adv
.Lh_n4:
    cmp $10, %rdx
    jne .Lh_n10
    mov %rbx, %rdi; lea s_hn_conn(%rip), %rsi; call mem_eq_ci
    test %eax, %eax; jz .Lh_next
    pop %rsi; pop %rdi; pop %r8
    push %r8; push %rdi; push %rsi
    lea s_tok_close(%rip), %rdx; mov $5, %ecx; call hdr_has_token
    test %eax, %eax; jz .Lh_chk_ka
    movq $1, -72(%rbp)
.Lh_chk_ka:
    pop %rsi; pop %rdi; pop %r8
    push %r8
    lea s_tok_ka(%rip), %rdx; mov $10, %ecx; call hdr_has_token
    test %eax, %eax; jz .Lh_ka_d
    movq $1, -80(%rbp)
.Lh_ka_d:
    pop %r8
    jmp .Lh_adv
.Lh_n10:
    cmp $13, %rdx
    jne .Lh_n13
    mov %rbx, %rdi; lea s_hn_inm(%rip), %rsi; call mem_eq_ci
    test %eax, %eax; jz .Lh_next
    pop %rsi; pop %rdi; pop %r8
    mov %rdi, -88(%rbp)
    mov %rsi, -96(%rbp)
    jmp .Lh_adv
.Lh_n13:
    cmp $14, %rdx
    jne .Lh_n14
    mov %rbx, %rdi; lea s_hn_cl(%rip), %rsi; call mem_eq_ci
    test %eax, %eax; jz .Lh_next
    pop %rsi; pop %rdi; pop %r8
    # Reject duplicate or non-zero Content-Length.
    cmpq $0, -64(%rbp); jne .Lsend_400
    movq $1, -64(%rbp)
    test %rsi, %rsi; jz .Lsend_400
    xor %ecx, %ecx
.Lcl_z:
    cmp %rsi, %rcx; jae .Lh_adv
    cmpb $48, (%rdi,%rcx); jne .Lsend_400
    inc %ecx; jmp .Lcl_z
.Lh_n14:
    cmp $17, %rdx
    jne .Lh_next
    mov %rbx, %rdi; lea s_hn_te(%rip), %rsi; call mem_eq_ci
    test %eax, %eax; jz .Lh_next
    add $24, %rsp
    jmp .Lsend_400
.Lh_next:
    pop %rsi; pop %rdi; pop %r8
.Lh_adv:
    lea 2(%r8), %rbx
    jmp .Lhdr_lp
.Lv_bad:
    add $16, %rsp
    jmp .Lsend_400

.Lhdr_done:
    # HTTP/1.1 requires exactly one Host header.
    cmpq $1, -32(%rbp)
    jne .Lroute
    cmpq $1, -56(%rbp)
    jne .Lsend_400

.Lroute:
    # 1. /healthz
    cmpq $8, -48(%rbp)
    jne .Lr_chk_idx
    mov -40(%rbp), %rdi
    lea s_healthz(%rip), %rsi
    mov $8, %edx
    call mem_eq
    test %eax, %eax
    jz .Lr_chk_idx
    mov -24(%rbp), %rdi
    mov $2, %esi
    call sx_pp_method_gate
    cmp $2, %rax
    je .Lsend_405_gh
    lea s_ok_body(%rip), %r8
    mov $3, %r9
    mov $200, %edi
    mov $10, %esi           # text/plain; charset=utf-8
    xor %edx, %edx          # flags = 0
    xor %ecx, %ecx          # no etag
    jmp .Lemit_resp

.Lr_chk_idx:
    # 2. /apps/index.json OPTIONS -> 204 with CORS, non-GET/HEAD/OPTIONS -> 405
    cmpq $16, -48(%rbp)
    jne .Lr_chk_puz
    mov -40(%rbp), %rdi
    lea s_index_json(%rip), %rsi
    mov $16, %edx
    call mem_eq
    test %eax, %eax
    jz .Lr_chk_puz
    movq $FLAG_CORS_JSON, -112(%rbp)
    mov -24(%rbp), %rdi
    mov $1, %esi
    call sx_pp_method_gate
    cmp $2, %rax
    je .Lsend_405_gho
    cmpq $2, -24(%rbp)
    jne .Lr_lookup
    # 204 No Content with CORS and Cache-Control: no-transform.
    mov $204, %edi
    xor %esi, %esi
    mov $FLAG_CORS_JSON, %edx
    xor %ecx, %ecx
    xor %r8d, %r8d
    xor %r9d, %r9d
    jmp .Lemit_resp

.Lr_chk_puz:
    # 3. Puzzled -> Tryit 301 redirects (before trailing-slash rule).
    mov -40(%rbp), %rdi
    mov -48(%rbp), %rsi
    call match_puzzled
    test %rax, %rax
    jz .Lr_chk_slash
    push %rax               # loc ptr (preserve across sx_pp_method_gate)
    push %rdx               # loc len
    mov -24(%rbp), %rdi
    mov $3, %esi
    call sx_pp_method_gate
    pop %r9                 # loc len
    pop %r8                 # loc ptr
    cmp $2, %rax
    je .Lsend_405_gh
    jmp .Lemit_301

.Lr_chk_slash:
    # 4. Trailing slash canonicalization (relative 301).
    mov -48(%rbp), %rax
    cmp $1, %rax
    jbe .Lr_chk_method_static
    mov -40(%rbp), %rdi
    cmpb $47, -1(%rdi,%rax)
    jne .Lr_chk_method_static
    mov -24(%rbp), %rdi
    mov $3, %esi
    call sx_pp_method_gate
    cmp $2, %rax
    je .Lsend_405_gh
    mov -40(%rbp), %r8
    mov -48(%rbp), %r9
    dec %r9
    jmp .Lemit_301

.Lr_chk_method_static:
    mov -24(%rbp), %rdi
    xor %esi, %esi
    call sx_pp_method_gate
    cmp $2, %rax
    je .Lsend_405_gh

.Lr_lookup:
    # 5. Binary search dist.pack.
    mov -40(%rbp), %rdi
    mov -48(%rbp), %rsi
    mov %r15, %rdx
    call pack_lookup
    test %rax, %rax
    jz .Lsend_404
    mov %rax, -104(%rbp)
    movl 40(%rax), %edx
    mov %rdx, -112(%rbp)
    # Check If-None-Match (ETag).
    mov -96(%rbp), %rsi
    test %rsi, %rsi
    jz .Lr_send_200
    mov -88(%rbp), %rdi
    mov 24(%rax), %rdx
    add S_PACK_PTR(%r15), %rdx
    movl 32(%rax), %ecx
    call inm_matches
    test %eax, %eax
    jz .Lr_send_200
    mov -104(%rbp), %rcx    # entry ptr for ETag
    mov $304, %edi
    xor %esi, %esi
    mov -112(%rbp), %rdx
    xor %r8d, %r8d
    xor %r9d, %r9d
    jmp .Lemit_resp

.Lr_send_200:
    mov -104(%rbp), %rcx
    mov 8(%rcx), %r8
    add S_PACK_PTR(%r15), %r8
    mov 16(%rcx), %r9
    movl 36(%rcx), %esi
    mov -112(%rbp), %rdx
    mov $200, %edi
    jmp .Lemit_resp

.Lsend_400:
    mov $400, %edi
    mov $10, %esi
    xor %edx, %edx
    xor %ecx, %ecx
    lea s_e400_body(%rip), %r8
    mov $12, %r9
    jmp .Lemit_resp

.Lsend_405_gh:
    mov $405, %edi
    mov $10, %esi
    xor %edx, %edx
    xor %ecx, %ecx
    lea s_e405_body(%rip), %r8
    mov $19, %r9
    jmp .Lemit_resp

.Lsend_405_gho:
    mov $405, %edi
    mov $10, %esi
    mov $FLAG_CORS_JSON, %edx
    xor %ecx, %ecx
    lea s_e405_body(%rip), %r8
    mov $19, %r9
    jmp .Lemit_resp

.Lsend_404:
    mov S_NF_IDX(%r15), %rax
    cmp $-1, %rax
    je .Lsend_404_empty
    shl $6, %rax
    mov S_PACK_PTR(%r15), %r10
    lea 32(%r10,%rax), %r11
    mov 8(%r11), %r8
    add %r10, %r8
    mov 16(%r11), %r9
    mov $404, %edi
    xor %esi, %esi          # text/html; charset=utf-8
    xor %edx, %edx
    xor %ecx, %ecx
    jmp .Lemit_resp
.Lsend_404_empty:
    mov $404, %edi
    mov $10, %esi
    xor %edx, %edx
    xor %ecx, %ecx
    lea s_e405_body(%rip), %r8
    xor %r9d, %r9d
    jmp .Lemit_resp

# Emit 301 redirect: Location=(r8, r9).
.Lemit_301:
    push %r8
    push %r9
    lea C_TX_HDR(%r14), %rdi
    lea s_st_301(%rip), %rsi
    mov $len_st_301, %edx
    call buf_copy
    mov %rax, %rdi
    lea s_h_loc(%rip), %rsi
    mov $10, %edx
    call buf_copy
    mov %rax, %rdi
    pop %r9
    pop %r8
    mov %r8, %rsi
    mov %r9, %rdx
    call buf_copy
    mov %rax, %rdi
    lea s_crlf(%rip), %rsi
    mov $2, %edx
    call buf_copy
    mov %rax, %rdi
    # Shared headers: status=301, flags=0, body_len=0, no etag, no ctype.
    mov $301, %ebx
    xor %r12d, %r12d        # flags
    xor %r13d, %r13d        # body_len = 0
    xor %eax, %eax
    mov %rax, C_BODY_PTR(%r14)
    mov %rax, C_BODY_LEN(%r14)
    jmp .Lemit_common_hdrs

# Emit response: edi=status, esi=ctype, edx=flags, rcx=entry_ptr (for ETag on 200/304), r8=body_ptr, r9=body_len.
.Lemit_resp:
    mov %edi, %ebx          # status
    mov %rdx, %r12          # flags
    mov %r9, %r13           # body_len (for Content-Length)
    mov %r8, C_BODY_PTR(%r14)
    # Omit body bytes on HEAD, 204, 304.
    mov %r9, C_BODY_LEN(%r14)
    cmpq $1, -24(%rbp)
    je .Lno_body
    cmp $204, %ebx
    je .Lno_body
    cmp $304, %ebx
    jne .Lbody_ok
.Lno_body:
    movq $0, C_BODY_LEN(%r14)
.Lbody_ok:
    push %rsi
    push %rcx
    lea C_TX_HDR(%r14), %rdi
    cmp $200, %ebx; je .Ls200
    cmp $204, %ebx; je .Ls204
    cmp $304, %ebx; je .Ls304
    cmp $400, %ebx; je .Ls400
    cmp $404, %ebx; je .Ls404
    lea s_st_405(%rip), %rsi; mov $len_st_405, %edx; jmp .Lsc_em
.Ls200: lea s_st_200(%rip), %rsi; mov $len_st_200, %edx; jmp .Lsc_em
.Ls204: lea s_st_204(%rip), %rsi; mov $len_st_204, %edx; jmp .Lsc_em
.Ls304: lea s_st_304(%rip), %rsi; mov $len_st_304, %edx; jmp .Lsc_em
.Ls400: lea s_st_400(%rip), %rsi; mov $len_st_400, %edx; jmp .Lsc_em
.Ls404: lea s_st_404(%rip), %rsi; mov $len_st_404, %edx
.Lsc_em:
    call buf_copy
    mov %rax, %rdi
    pop %rcx
    pop %rsi
    # Allow header on 405.
    cmp $405, %ebx
    jne .Lchk_ct
    push %rsi
    push %rcx
    test $FLAG_CORS_JSON, %r12
    jnz .La_gho
    lea s_h_allow_gh(%rip), %rsi; mov $18, %edx; jmp .La_em
.La_gho:
    lea s_h_allow_gho(%rip), %rsi; mov $27, %edx
.La_em:
    call buf_copy
    mov %rax, %rdi
    pop %rcx
    pop %rsi
.Lchk_ct:
    # Content-Type on everything except 204 and 304.
    cmp $204, %ebx; je .Lchk_etag
    cmp $304, %ebx; je .Lchk_etag
    push %rcx
    call append_ctype
    mov %rax, %rdi
    pop %rcx
.Lchk_etag:
    test %rcx, %rcx
    jz .Lemit_common_hdrs
    push %rcx
    lea s_h_etag(%rip), %rsi; mov $6, %edx; call buf_copy; mov %rax, %rdi
    pop %rcx
    mov 24(%rcx), %rsi; add S_PACK_PTR(%r15), %rsi
    movl 32(%rcx), %edx
    call buf_copy; mov %rax, %rdi
    lea s_crlf(%rip), %rsi; mov $2, %edx; call buf_copy; mov %rax, %rdi

.Lemit_common_hdrs:
    # X-Content-Type-Options + Referrer-Policy.
    lea s_sec_hdrs(%rip), %rsi; mov $len_sec_hdrs, %edx; call buf_copy; mov %rax, %rdi
    # Cache-Control via proved sx_pp_cache_policy(status, flags).
    push %rdi
    mov %ebx, %edi
    mov %r12, %rsi
    call sx_pp_cache_policy
    pop %rdi
    cmp $1, %rax; je .Lcc1
    cmp $2, %rax; je .Lcc2
    cmp $3, %rax; je .Lcc3
    lea s_cc_0(%rip), %rsi; mov $len_cc_0, %edx; jmp .Lcc_em
.Lcc1: lea s_cc_1(%rip), %rsi; mov $len_cc_1, %edx; jmp .Lcc_em
.Lcc2: lea s_cc_2(%rip), %rsi; mov $len_cc_2, %edx; jmp .Lcc_em
.Lcc3: lea s_cc_3(%rip), %rsi; mov $len_cc_3, %edx
.Lcc_em:
    call buf_copy; mov %rax, %rdi
    # CORS headers via proved sx_pp_cors_enabled(flags).
    push %rdi
    mov %r12, %rdi
    call sx_pp_cors_enabled
    pop %rdi
    test %rax, %rax
    jz .Lchk_csp
    lea s_cors_hdrs(%rip), %rsi; mov $len_cors_hdrs, %edx; call buf_copy; mov %rax, %rdi
.Lchk_csp:
    # CSP via proved sx_pp_csp_script_self(flags).
    push %rdi
    mov %r12, %rdi
    call sx_pp_csp_script_self
    pop %rdi
    test %rax, %rax
    jnz .Lcsp_s
    lea s_csp_none(%rip), %rsi; mov $len_csp_none, %edx; jmp .Lcsp_em
.Lcsp_s:
    lea s_csp_self(%rip), %rsi; mov $len_csp_self, %edx
.Lcsp_em:
    call buf_copy; mov %rax, %rdi
    # Content-Length (omit on 204 and 304).
    cmp $204, %ebx; je .Lchk_ka
    cmp $304, %ebx; je .Lchk_ka
    lea s_h_cl(%rip), %rsi; mov $16, %edx; call buf_copy; mov %rax, %rdi
    mov %r13, %rsi; call fmt_u64; mov %rax, %rdi
    lea s_crlf(%rip), %rsi; mov $2, %edx; call buf_copy; mov %rax, %rdi
.Lchk_ka:
    # Keep-Alive decision via proved sx_pp_keep_alive.
    push %rdi
    mov -32(%rbp), %rdi
    mov -72(%rbp), %rsi
    mov -80(%rbp), %rdx
    mov %ebx, %ecx
    movl S_DRAINING(%r15), %r8d
    call sx_pp_keep_alive
    movl %eax, C_KEEP_ALIVE(%r14)
    pop %rdi
    test %rax, %rax
    jnz .Lend_hdrs
    lea s_h_close(%rip), %rsi; mov $19, %edx; call buf_copy; mov %rax, %rdi
.Lend_hdrs:
    lea s_crlf(%rip), %rsi; mov $2, %edx; call buf_copy; mov %rax, %rdi
    lea C_TX_HDR(%r14), %rcx
    sub %rcx, %rax
    movl %eax, C_HDR_LEN(%r14)
    movl $0, C_HDR_SENT(%r14)
    movq $0, C_BODY_SENT(%r14)
    mov $1, %eax

.Lret:
    pop %r15
    pop %r14
    pop %r13
    pop %r12
    pop %rbx
    leave
    ret

.section .note.GNU-stack,"",@progbits
