const char calc_log_tag[] = "calc-log";

int calc_checksum(int value)
{
    return (value ^ 0x5a) + calc_log_tag[0];
}
