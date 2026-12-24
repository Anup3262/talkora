// A socket joins one meeting. All relays use the checked room and session.
function bindRoom(socket, io, Meeting) {
  socket.once("join-room", async (roomId) => {
    const user = socket.request.session?.user;
    if (!user?.id || typeof roomId !== "string" || !roomId.trim()) {
      return socket.emit("room-error");
    }

    try {
      const member = await Meeting.exists({
        roomId,
        $or: [{ createdBy: user.id }, { joinedUsers: user.id }],
      });
      if (!member) return socket.emit("room-error");
      if (!socket.connected) return;

      const channel = "meeting:" + roomId;
      await socket.join(channel);
      socket.on("send-message", (data) => {
        if (typeof data?.message !== "string") return;
        const message = data.message.trim();
        if (!message || message.length > 2000) return;
        io.to(channel).emit("receive-message", { user: user.name, message });
      });

      for (const event of ["offer", "answer", "ice-candidate"]) {
        socket.on(event, (data) => socket.to(channel).emit(event, data));
      }
      socket.once("disconnect", () => {
        socket.to(channel).emit("user-disconnected", user.id);
      });
      socket.emit("room-ready");
      socket.to(channel).emit("user-connected", user.id);
    } catch (error) {
      console.error("Room join failed", error.message);
      socket.emit("room-error");
    }
  });
}

module.exports = bindRoom;
