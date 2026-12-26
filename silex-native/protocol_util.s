/* Puzzled->Tryit 301 redirects, trailing-slash 301, static 503 boundary, emitter. */
.Lr_redir:
    /* Exact Puzzled -> Tryit redirects (with or without trailing slash). */
    lea .Ls_puz(%rip), %rsi; mov $13, %edx; lea .Ls_t_en(%rip), %r8; mov $18, %r9d
    call .Ltry_redir
    test %eax, %eax; jnz .Lemit_301
    lea .Ls_puz_p(%rip), %rsi; mov $21, %edx; lea .Ls_t_enp(%rip), %r8; mov $25, %r9d
    call .Ltry_redir
    test %eax, %eax; jnz .Lemit_301
    lea .Ls_puz_t(%rip), %rsi; mov $19, %edx; lea .Ls_t_ent(%rip), %r8; mov $23, %r9d
    call .Ltry_redir
    test %eax, %eax; jnz .Lemit_301
    lea .Ls_puz_s(%rip), %rsi; mov $21, %edx; lea .Ls_t_ens(%rip), %r8; mov $25, %r9d
    call .Ltry_redir
    test %eax, %eax; jnz .Lemit_301
    lea .Ls_zpuz(%rip), %rsi; mov $21, %edx; lea .Ls_t_zh(%rip), %r8; mov $23, %r9d
    call .Ltry_redir
    test %eax, %eax; jnz .Lemit_301
    lea .Ls_zpuz_p(%rip), %rsi; mov $29, %edx; lea .Ls_t_zhp(%rip), %r8; mov $31, %r9d
    call .Ltry_redir
    test %eax, %eax; jnz .Lemit_301
    lea .Ls_zpuz_t(%rip), %rsi; mov $27, %edx; lea .Ls_t_zht(%rip), %r8; mov $29, %r9d
    call .Ltry_redir
    test %eax, %eax; jnz .Lemit_301
    lea .Ls_zpuz_s(%rip), %rsi; mov $29, %edx; lea .Ls_t_zhs(%rip), %r8; mov $31, %r9d
    call .Ltry_redir
    test %eax, %eax; jnz .Lemit_301

    /* Trailing-slash 301 canonicalization (nginx.conf: ^(/.+)/$). */
    mov 184(%rsp), %rax
    cmp $1, %rax
    jbe .Lr_static
    mov 176(%rsp), %rdi
    cmpb $47, -1(%rdi,%rax)
    jne .Lr_static
    dec %rax
    cmp $200, %rax
    ja .Lbad_req
    mov %rdi, 104(%rsp)
    mov %rax, 96(%rsp)
    jmp .Lemit_301

.Lemit_301:
    cmp $2, %ebp
    jae .Lm_gh
    movq $2, 224(%rsp)
    movq $1, 208(%rsp)
    xor %r8d, %r8d
    mov $7, %r9d            /* 301 Moved Permanently */
    jmp .Lemit

.Lr_static:
    lea .Ls_aasa(%rip), %rsi; mov $39, %edx; call .Lpath_eq; test %eax, %eax; jnz .Ls_chk
    lea .Ls_al(%rip), %rsi; mov $28, %edx; call .Lpath_eq; test %eax, %eax; jnz .Ls_chk
    lea .Ls_apps(%rip), %rsi; mov $5, %edx; call .Lpath_eq; test %eax, %eax; jnz .Ls_chk
    lea .Ls_apps_p(%rip), %rsi; mov $6, %edx; call .Lpath_pfx; test %eax, %eax; jnz .Ls_chk
    jmp .Lnot_found
.Ls_chk:
    cmp $2, %ebp
    jae .Lm_gh
.Lstatic_503:
    lea .Ls_e503(%rip), %rsi
    mov $34, %edx
    mov $5, %r9d
    jmp .Lerr_cp
.Lbad_req:
    lea .Ls_e400(%rip), %rsi
    mov $23, %edx
    mov $1, %r9d
    jmp .Lerr_cp
.Lnot_found:
    lea .Ls_e404(%rip), %rsi
    mov $21, %edx
    mov $3, %r9d
    jmp .Lerr_cp
.Lm_get: xor %edx, %edx; jmp .Lm_na
.Lm_gh: mov $1, %edx; jmp .Lm_na
.Lm_gho: mov $2, %edx
.Lm_na:
    mov %rdx, 216(%rsp)
    lea .Ls_e405(%rip), %rsi
    mov $30, %edx
    mov $4, %r9d
.Lerr_cp:
    mov %rsp, %rdi
    call .Lmcp
    mov %rdx, %r8

.Lemit:
    mov %r14, %rdi
    cmp $0, %r9d; jne .Ls1; lea .Ls_st200(%rip), %rsi; mov $17, %edx; jmp .Lsc
.Ls1: cmp $1, %r9d; jne .Ls2; lea .Ls_st400(%rip), %rsi; mov $26, %edx; jmp .Lsc
.Ls2: cmp $3, %r9d; jne .Ls3; lea .Ls_st404(%rip), %rsi; mov $24, %edx; jmp .Lsc
.Ls3: cmp $4, %r9d; jne .Ls4; lea .Ls_st405(%rip), %rsi; mov $33, %edx; jmp .Lsc
.Ls4: cmp $5, %r9d; jne .Ls5; lea .Ls_st503(%rip), %rsi; mov $34, %edx; jmp .Lsc
.Ls5: cmp $6, %r9d; jne .Ls6; lea .Ls_st204(%rip), %rsi; mov $25, %edx; jmp .Lsc
.Ls6: lea .Ls_st301(%rip), %rsi; mov $32, %edx
.Lsc:
    call .Lmcp_a
    cmpq $2, 224(%rsp); je .Lno_ct
    cmpq $1, 224(%rsp); jne .Lct_j
    lea .Ls_ct_t(%rip), %rsi; mov $41, %edx; jmp .Lct_c
.Lct_j:
    lea .Ls_ct_j(%rip), %rsi; mov $47, %edx
.Lct_c:
    call .Lmcp_a
.Lno_ct:
    lea .Ls_hdrs(%rip), %rsi
    mov $83, %edx
    call .Lmcp_a
    cmp $7, %r9d
    jne .Lno_loc
    lea .Ls_loc(%rip), %rsi; mov $10, %edx; call .Lmcp_a
    mov 104(%rsp), %rsi; mov 96(%rsp), %rdx; call .Lmcp_a
    lea .Ls_crlf(%rip), %rsi; mov $2, %edx; call .Lmcp_a
.Lno_loc:
    cmp $4, %r9d
    jne .Lna
    mov 216(%rsp), %rax
    test %eax, %eax; jnz .La1; lea .Ls_ag(%rip), %rsi; mov $12, %edx; jmp .Lac
.La1: cmp $1, %eax; jne .La2; lea .Ls_agh(%rip), %rsi; mov $18, %edx; jmp .Lac
.La2: lea .Ls_agho(%rip), %rsi; mov $27, %edx
.Lac: call .Lmcp_a
.Lna:
    cmp $6, %r9d; je .Lend_hdr
    cmp $7, %r9d; je .Lend_hdr
    lea .Ls_clh(%rip), %rsi; mov $16, %edx; call .Lmcp_a
    mov %r8, %rsi; call .Lfmt_u
    lea .Ls_crlf(%rip), %rsi; mov $2, %edx; call .Lmcp_a
.Lend_hdr:
    lea .Ls_crlf(%rip), %rsi; mov $2, %edx; call .Lmcp_a
    mov %rdi, %r10
    sub %r14, %r10
    cmpq $0, 208(%rsp); jne .Lhc
    lea (%r10,%r8), %rcx
    cmp $512, %rcx; ja .Lovf
    mov %rsp, %rsi; mov %r8, %rdx; call .Lmcp
    lea (%r10,%r8), %rax; jmp .Lret
.Lhc:
    mov %r10, %rax
    cmp $512, %rax; jbe .Lret
.Lovf: mov $513, %eax
.Lret:
    add $232, %rsp
    pop %r15; pop %r14; pop %r13; pop %r12; pop %rbp; pop %rbx
    ret

/* Match path == lit OR path == lit + "/" (call shifts rsp +8). */
.Ltry_redir:
    mov 192(%rsp), %rax
    cmp %edx, %eax
    je .Ltr_eq
    lea 1(%rdx), %ecx
    cmp %ecx, %eax
    jne .Ltr_no
    mov 184(%rsp), %rdi
    cmpb $47, (%rdi,%rdx)
    jne .Ltr_no
.Ltr_eq:
    mov 184(%rsp), %rdi
    call .Lmeq
    test %eax, %eax
    jz .Ltr_no
    mov %r8, 112(%rsp)      /* loc_ptr = caller 104(%rsp) */
    mov %r9, 104(%rsp)      /* loc_len = caller 96(%rsp) */
    mov $1, %eax
    ret
.Ltr_no:
    xor %eax, %eax
    ret

.Lpath_eq:
    mov 192(%rsp), %rax
    cmp %edx, %eax; jne .Lpe_no
    mov 184(%rsp), %rdi
    jmp .Lmeq
.Lpe_no: xor %eax, %eax; ret

.Lpath_pfx:
    mov 192(%rsp), %rax
    cmp %edx, %eax; jbe .Lpe_no
    mov 184(%rsp), %rdi
    jmp .Lmeq

.include "protocol_data.s"
