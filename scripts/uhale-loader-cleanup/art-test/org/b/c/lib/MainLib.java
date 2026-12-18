package org.b.c.lib;

/**
 * Test double of the firmware's loader class. It has the same name and the same shape as the
 * loader described in docs/uhale-systemui-loader-cleanup.md: the static initializer loads the
 * library and does not catch UnsatisfiedLinkError, and the native call runs on a thread inside
 * catch (Throwable). The only difference: the library path comes from -Dstub.path.
 *
 * This proves what the frame's own ART and linker do with the stub. It does not prove that your
 * firmware's MainLib has this shape; check that in a decompiler first.
 */
public final class MainLib {
    static {
        System.load(System.getProperty("stub.path"));
    }

    private MainLib() {
    }

    private static native int nativeInit();

    public static void initialize() throws InterruptedException {
        Thread worker = new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    int result = nativeInit();
                    System.out.println("NATIVE_RETURNED " + result);
                } catch (Throwable th) {
                    System.out.println("CAUGHT " + th);
                }
            }
        });
        worker.start();
        worker.join();
    }
}
