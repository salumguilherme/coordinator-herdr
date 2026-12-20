# Coordinator for Herdr

Coordinator organizes Herdr sessions into spaces and presents the agents working within them.

## Language

**Space**:
An independent workspace on a machine, containing its own tabs and terminals. Two spaces may share a working directory and still represent distinct work.

**Kept space**:
A closed **Space** remembered by Coordinator so the user can explicitly reopen it.

**Agent**:
A terminal running a program that reports agent status to Herdr.

**Space membership**:
The relationship assigning an **Agent** or terminal to a **Space**.

**Parent**:
The terminal that launched a child terminal. This relationship records ancestry independently of **Space membership**.

**Working directory**:
The folder a terminal is currently operating in. Several terminals and spaces may use the same directory.

**Sub-agent**:
An **Agent** launched by another terminal. A sub-agent without explicit **Space membership** inherits the space of its nearest ancestor with membership.

**Surviving descendant**:
A live sub-agent whose intermediate **Parent** or ancestor has finished.

**Unassigned agent**:
An **Agent** whose **Space membership** cannot be established from explicit membership or verified ancestry.
