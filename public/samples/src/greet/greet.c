#include <stdio.h>

extern void greet(const char *name);
extern int greet_version(void);

int main(int argc, char **argv)
{
    const char *name = argc > 1 ? argv[1] : "ELF";

    greet(name);
    printf("greet_version=%d\n", greet_version());
    return 0;
}
