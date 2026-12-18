/**
 * Runs on the frame with dalvikvm, as the shell user, without changing /system.
 * Prints RESULT_OK when the caller of MainLib.initialize() survives (what
 * SystemUIApplication.onCreate needs), and RESULT_CRASH otherwise.
 */
public final class StubTest {
    private StubTest() {
    }

    public static void main(String[] args) {
        try {
            org.b.c.lib.MainLib.initialize();
            System.out.println("RESULT_OK");
        } catch (Throwable th) {
            System.out.println("RESULT_CRASH " + th);
        }
    }
}
