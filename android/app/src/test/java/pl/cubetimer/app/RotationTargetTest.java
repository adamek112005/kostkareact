package pl.cubetimer.app;

import static org.junit.Assert.assertEquals;
import org.junit.Test;

public class RotationTargetTest {
    @Test public void phoneAngles() {
        for (int angle : new int[]{0, 25, 335, 359}) assertEquals(0, RotationTarget.fromAngle(angle, false));
        assertEquals(90, RotationTarget.fromAngle(89, false));
        assertEquals(270, RotationTarget.fromAngle(275, false));
        for (int angle : new int[]{-1, 45, 130, 180, 315}) assertEquals(-1, RotationTarget.fromAngle(angle, false));
    }

    @Test public void landscapeNativeDevice() {
        assertEquals(0, RotationTarget.fromAngle(270, true));
        assertEquals(90, RotationTarget.fromAngle(0, true));
        assertEquals(270, RotationTarget.fromAngle(180, true));
    }
}
