/*
 * Shared library with two __thread variables, compiled -fPIC with the
 * global-dynamic TLS model.  Its functions reach the variables through
 * __tls_get_addr@plt (GOT slots relocated with R_X86_64_DTPMOD64 /
 * R_X86_64_DTPOFF64), unlike the executable's fixed %fs offsets.
 */
__thread int tls_counter = 0x1234;
__thread int tls_zero;

int tls_read(void)
{
    return tls_counter + tls_zero;
}

void tls_bump(void)
{
    tls_counter += 1;
    tls_zero = 7;
}
