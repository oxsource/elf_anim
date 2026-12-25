#include <dlfcn.h>
#include <stdio.h>

int main(int argc, char **argv)
{
    const char *path = argc > 1 ? argv[1] : "./libgreet.so.1";
    void *handle = dlopen(path, RTLD_NOW | RTLD_LOCAL);
    if (!handle) {
        fprintf(stderr, "dlopen failed: %s\n", dlerror());
        return 1;
    }

    void (*greet)(const char *) = (void (*)(const char *))dlsym(handle, "greet");
    int (*greet_version)(void) = (int (*)(void))dlsym(handle, "greet_version");
    if (!greet || !greet_version) {
        fprintf(stderr, "dlsym failed: %s\n", dlerror());
        dlclose(handle);
        return 1;
    }

    greet("dlopen");
    printf("greet_version=%d (via dlsym)\n", greet_version());
    dlclose(handle);
    return 0;
}
